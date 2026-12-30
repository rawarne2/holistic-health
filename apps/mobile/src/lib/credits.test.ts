/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from '@jest/globals';

import { CREDITS } from './credits';

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

describe('CREDITS', () => {
  it('shows the exercise dataset notice word for word', () => {
    const file = readFileSync(join(__dirname, '../../../../packages/food-import/data/EXERCISES-LICENSE.md'), 'utf8');
    const start = file.indexOf('MIT License\n\nCopyright');
    const notice = file.slice(start, file.indexOf('## Media exception'));
    expect(start).toBeGreaterThan(0);
    expect(oneLine(CREDITS.find(({ title }) => title === 'Exercise library')!.notice!)).toBe(oneLine(notice));
  });

  it('gives Open Food Facts the notice its license asks for, with links to both', () => {
    const { text, links } = CREDITS.find(({ title }) => title === 'Open Food Facts')!;
    expect(text).toContain('Contains information from Open Food Facts, which is made available here under the Open Database License (ODbL).');
    expect(links.map(({ url }) => url)).toEqual(
      expect.arrayContaining(['https://world.openfoodfacts.org/', 'https://opendatacommons.org/licenses/odbl/1-0/']),
    );
  });

  it('links only to secure pages', () => {
    for (const { url } of CREDITS.flatMap(({ links }) => links)) expect(url).toMatch(/^https:\/\//);
  });
});
