import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

function normalizeRepositoryUrl(value) {
  if (!value) return '';
  const raw = typeof value === 'string' ? value : (value.url || '');
  return String(raw)
    .replace(/^git\+/, '')
    .replace(/^git:\/\//, 'https://')
    .replace(/\.git$/, '');
}

export const VERSION = pkg.version;
export const PACKAGE_NAME = pkg.name;
export const CLI_NAME = 'kiem-tra';
export const REPOSITORY_URL = normalizeRepositoryUrl(pkg.repository);
