"""Synthetic Spring Boot archives. No registry, application sources or host Docker access."""
from hashlib import sha256
from io import BytesIO
from pathlib import Path
import subprocess
import sys
import warnings
import zipfile

classes = 'BOOT-INF/classes/'
lib = 'BOOT-INF/lib/'
core = lib + 'hospital-core-0.0.1-SNAPSHOT.jar'
catalog = 'x/CatalogDatabaseUpgradeService.class'
sso = 'x/ForumSsoController.class'
upgrade = 'x/ForumSsoDatabaseUpgradeService.class'
provision = 'x/ForumProvisioningService.class'
admin = 'x/Admin.class'
template = 'templates/admin.html'
config = 'spring.config.import=configtree:/run/secrets/,file:/run/secrets/steam-auth.properties,file:/run/secrets/snail-job.properties\n'


def archive(entries):
    raw = BytesIO()
    with zipfile.ZipFile(raw, 'w') as jar, warnings.catch_warnings():
        warnings.filterwarnings('ignore', message='Duplicate name:')
        for name, data in entries:
            jar.writestr(name, data)
    return raw.getvalue()


def prepare():
    for mode, version, column, index in [
        ('ok', 20, 'item_key', 'idx_item'),
        ('version', 21, 'item_key', 'idx_item'),
        ('column', 20, 'item_key_extra', 'idx_item'),
        ('index', 20, 'item_key', 'idx_item_extra')
    ]:
        java = Path('CatalogDatabaseUpgradeService.java')
        java.write_text(f'''package x;
public final class CatalogDatabaseUpgradeService {{
  private static final int MARKER_VERSION = {version};
  private static final String COLUMN = "{column}";
  private static final String INDEX = "{index}";
}}
class ForumSsoController {{}}
class ForumSsoDatabaseUpgradeService {{}}
class ForumProvisioningService {{}}
class Admin {{}}
''', encoding='utf-8')
        subprocess.run(['javac', '-d', mode, str(java)], check=True)
    migrations = Path('app/migrations')
    migrations.mkdir(parents=True)
    sql = b'select 1;\n'
    (migrations / '001.sql').write_bytes(sql)
    (migrations / 'SHA256SUMS').write_bytes((sha256(sql).hexdigest() + '  ./001.sql\n').encode())


def build(case):
    def bytecode(name):
        mode = case if name == catalog and case in ('version','column','index') else 'ok'
        return (Path(mode) / name).read_bytes()
    props = config if case != 'config' else 'spring.config.import=other\n'
    outer = [(classes + 'application-prod.properties', props), (classes + upgrade, bytecode(upgrade))]
    if case != 'sso':
        outer.append((classes + sso, bytecode(sso)))
    else:
        outer.append((classes + sso.replace('.class','Xclass'), bytecode(sso)))
    shared = [(provision, bytecode(provision))] if case != 'provision' else []
    other = [('other.txt', b'data')]
    entry = (catalog, bytecode(admin if case == 'identity' else catalog))
    if case in ('flat', 'top', 'shadow'):
        outer.append((classes + catalog, bytecode(catalog)))
    if case == 'flat':
        outer.extend([(classes + provision, bytecode(provision)), (classes + admin, bytecode(admin)),
                      (classes + template, b'flat')])
    elif case != 'top':
        shared.append(entry)
    if case == 'admin-top':
        outer.append((classes + admin, bytecode(admin)))
    if case == 'template-top':
        outer.append((classes + template, b'template'))
    if case == 'admin-other':
        other.append((admin, bytecode(admin)))
    if case == 'template-core':
        shared.append((template, b'template'))
    if case == 'versioned':
        other.append(('META-INF/versions/17/' + admin, bytecode(admin)))
    if case == 'duplicate':
        shared.append(entry)
    if case == 'unsafe':
        other.append(('../escape', b'no'))
    if case == 'duplicate-top':
        outer.append((classes + sso, bytecode(sso)))
    if case == 'multiple':
        outer.append((lib + 'hospital-core-2.0.jar', archive(shared)))
    if case not in ('flat','missing'):
        outer.append((core, b'broken' if case == 'broken' else archive(shared)))
    if case != 'flat':
        outer.append((lib + 'hospital-core-tests.jar', archive([('note',b'wrong version')])))
        others = archive(other)
        if case == 'crc':
            others = others.replace(b'data', b'xxxx', 1)
        outer.append((lib + 'other.jar', b'broken' if case == 'other-broken' else others))
    Path('app/app.jar').write_bytes(b'broken' if case == 'outer-broken' else archive(outer))


if __name__ == '__main__':
    if sys.argv[1] == 'prepare':
        prepare()
    else:
        build(sys.argv[1])
