import java.io.*;
import java.nio.file.*;
import java.util.*;
import java.util.zip.*;

// Run as a JDK source file inside the image. Never load application classes or
// turn archive-controlled names into filesystem destinations.
class GameImageArchive {
    static final String CLASSES = "BOOT-INF/classes/";
    static final String LIB = "BOOT-INF/lib/";
    static final String CONFIG = CLASSES + "application-prod.properties";
    final Set<String> top = new LinkedHashSet<>();
    final Set<String> absent = new HashSet<>();
    final Map<String, Set<String>> nested = new LinkedHashMap<>();
    final Map<String, String> owners = new HashMap<>();
    final Map<String, String> resolved = new HashMap<>();
    final String catalog;
    final boolean flat;

    GameImageArchive(List<String> lines) {
        flat = lines.get(0).equals("flat");
        catalog = lines.get(1);
        top.add(CONFIG);
        if (flat) top.add(CLASSES + catalog);
        for (String line : lines.subList(2, lines.size())) {
            String[] pair = line.split("\t", 2);
            String owner = pair[0], name = pair[1];
            if (owner.equals("absent")) {
                absent.add(name);
            } else if (owner.equals("top")) {
                top.add(name);
                if (!flat) owners.put(name.substring(CLASSES.length()), owner);
            } else {
                nested.computeIfAbsent(owner, k -> new LinkedHashSet<>()).add(name);
                owners.put(name, owner);
            }
        }
    }

    static void require(boolean ok, String message) throws IOException {
        if (!ok) throw new IOException(message);
    }

    static boolean matches(String selector, String name) {
        int star = selector.indexOf('*');
        if (star < 0) return name.equals(selector);
        return name.startsWith(selector.substring(0, star))
            && name.substring(star).matches("[0-9]+(?:\\.[0-9]+)*(?:-SNAPSHOT)?\\.jar");
    }

    void resolve(Set<String> names) throws IOException {
        for (String selector : nested.keySet()) {
            List<String> hits = new ArrayList<>();
            for (String name : names) if (matches(selector, name)) hits.add(name);
            require(hits.size() == 1, "expected one nested archive " + selector + ", found " + hits.size());
            require(resolved.put(hits.get(0), selector) == null, "ambiguous nested archive " + hits.get(0));
        }
    }

    void inspect(Path file, String layer, boolean outer) throws IOException {
        try (ZipFile zip = new ZipFile(file.toFile());
             ZipInputStream stream = new ZipInputStream(new BufferedInputStream(Files.newInputStream(file)))) {
            Set<String> names = new HashSet<>();
            Enumeration<? extends ZipEntry> entries = zip.entries();
            while (entries.hasMoreElements()) {
                ZipEntry entry = entries.nextElement();
                String name = entry.getName();
                require(!name.startsWith("/") && !name.contains("\\") && !name.contains(":")
                    && !name.contains("//") && name.chars().noneMatch(Character::isISOControl)
                    && Collections.disjoint(Arrays.asList(name.split("/")), List.of(".", "..", "")),
                    "unsafe entry path");
                require(names.add(name), "duplicate entry " + name);
            }
            require(!names.isEmpty(), "empty archive");
            if (outer) resolve(names);
            String owner = outer ? "top" : resolved.get(layer);
            Set<String> expected = outer ? top : nested.getOrDefault(owner, Collections.emptySet());
            for (String name : expected) require(names.contains(name), "missing entry " + name);

            // Check local records against the central directory and read through
            // each entry for CRC verification, including libraries used only by absent.
            for (ZipEntry entry; (entry = stream.getNextEntry()) != null;) {
                String name = entry.getName();
                require(names.remove(name), "unexpected local entry " + name);
                ZipEntry directory = zip.getEntry(name);
                String relative = name.startsWith(CLASSES) ? name.substring(CLASSES.length()) : name;
                String logical = relative.replaceFirst("^META-INF/versions/[0-9]+/", "");
                if (!flat && !entry.isDirectory()) {
                    require(!absent.contains(relative) && !absent.contains(logical), "forbidden entry " + name);
                    if (owners.containsKey(logical)) {
                        require(owners.get(logical).equals(owner) && expected.contains(name),
                            "conflicting source for " + name + ", expected " + owners.get(logical));
                    }
                }
                Path output = null;
                boolean library = outer && !flat && !entry.isDirectory() && name.startsWith(LIB);
                if (library) output = Path.of("library.jar");
                else if (outer && name.equals(CONFIG)) output = Path.of(CONFIG);
                else if (name.equals(outer ? CLASSES + catalog : catalog) && expected.contains(name)) {
                    output = Path.of("catalog.class");
                    Files.writeString(Path.of("catalog.origin"), layer + "!/" + name, StandardOpenOption.CREATE_NEW);
                }
                try (OutputStream out = output == null ? OutputStream.nullOutputStream()
                        : Files.newOutputStream(output, StandardOpenOption.CREATE_NEW)) {
                    stream.transferTo(out);
                }
                require(entry.getCrc() == directory.getCrc() && entry.getSize() == directory.getSize()
                        && entry.getMethod() == directory.getMethod(), "inconsistent entry " + name);
                if (library) {
                    try { inspect(output, name, false); }
                    finally { Files.deleteIfExists(output); }
                }
            }
            require(names.isEmpty(), "missing local entries");
        } catch (IOException | IllegalArgumentException e) {
            throw new IOException(layer + ": " + e.getMessage(), e);
        }
    }

    public static void main(String[] args) {
        try {
            Files.createDirectories(Path.of(CLASSES));
            new GameImageArchive(Files.readAllLines(Path.of("layout.tsv"))).inspect(Path.of(args[0]), "app.jar", true);
        } catch (IOException e) {
            System.err.println("ERROR: " + e.getMessage());
            System.exit(1);
        }
    }
}
