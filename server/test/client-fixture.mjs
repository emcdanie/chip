// A throwaway home for the client tests: made-up folders only, a stand-in BELLA, nothing of the real Mac. Not a test.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export function fixture(prefix) {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  const put = (rel, text = '') => {
    mkdirSync(join(tmp, rel, '..'), { recursive: true });
    writeFileSync(join(tmp, rel), text);
    return join(tmp, rel);
  };
  for (const dir of ['home', 'lookin', 'tmp', 'projects', 'review']) mkdirSync(join(tmp, dir), { recursive: true });
  put('bella-parts/tokens/bella.css', ':root {}\n');
  put('bella-parts/src/components/NavItem/NavItem.tsx', '\n');
  put('bella-parts/src/components/ListRow/ListRow.tsx', 'statusBar\n');
  put('bella-parts/src/components/TaskCard/TaskCard.tsx', 'onOpen\n');
  const bella = join(tmp, 'bella-parts');
  const git = (...a) => execFileSync('git', ['-C', bella, ...a], { stdio: 'ignore', env: Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_'))) });
  git('init', '-q', '-b', 'chip/parts-dev');
  git('config', 'user.email', 'test@example.invalid');
  git('config', 'user.name', 'test');
  git('add', '.');
  git('commit', '-qm', 'start');
  put('nda.txt', '# one term per line\nAcmeSecret\n');
  put('dist/index.html', '<!doctype html><title>CHIP</title>');
  const env = {
    CHIP_HOME: join(tmp, 'home'),
    CHIP_CLIENTS_DIR: join(tmp, 'home', '.chip', 'clients'),
    CHIP_PROJECTS_DIR: join(tmp, 'projects'),
    CHIP_CONFIG_FILE: join(tmp, 'chip.config.local.json'),
    CHIP_NDA_TERMS: join(tmp, 'nda.txt'),
    CHIP_LOOK_IN: join(tmp, 'lookin'),
    CHIP_MAIN_DIR: join(tmp, 'review'),
    CHIP_PROGRESS_DIR: join(tmp, 'review', 'progress'),
    CHIP_DIST: join(tmp, 'dist'),
    BELLA_DIR: bella,
    BELLA_PROPOSAL_BASE: 'chip/parts-dev',
  };
  return { tmp, bella, put, env };
}
