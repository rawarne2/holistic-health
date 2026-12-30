/** A link shown under a credit. */
export type CreditLink = { label: string; url: string };
export type Credit = { title: string; text: string; links: CreditLink[]; notice?: string };

/**
 * The MIT license asks for its notice in every copy of the material. The same text, with what it does not cover, is in
 * packages/food-import/data/EXERCISES-LICENSE.md.
 */
const EXERCISES_NOTICE = `MIT License

Copyright (c) 2026 Hasan Emir Yıldırım

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation and data files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;

/** Where the app's data comes from, in the words its owners ask for (terms read 2026-12-30). */
export const CREDITS: Credit[] = [
  {
    title: 'USDA FoodData Central',
    // The citation and license as given on fdc.nal.usda.gov/api-guide.
    text: 'Basic foods come from U.S. Department of Agriculture, Agricultural Research Service. FoodData Central, 2019. The data is in the public domain (CC0 1.0).',
    links: [{ label: 'fdc.nal.usda.gov', url: 'https://fdc.nal.usda.gov/' }],
  },
  {
    title: 'Open Food Facts',
    // The notice from section 4.3 of the license. Their terms also ask for a link to the site and credit to contributors.
    text: 'Packaged foods found by barcode. Contains information from Open Food Facts, which is made available here under the Open Database License (ODbL). The entries are written by Open Food Facts contributors and can be incomplete or wrong.',
    links: [
      { label: 'openfoodfacts.org', url: 'https://world.openfoodfacts.org/' },
      { label: 'Open Database License', url: 'https://opendatacommons.org/licenses/odbl/1-0/' },
      { label: 'Database Contents License', url: 'https://opendatacommons.org/licenses/dbcl/1-0/' },
    ],
  },
  {
    title: 'Exercise library',
    text: 'Exercise names and details come from exercises-dataset by Hasan Emir Yıldırım, under the MIT License. Some muscle labels were changed for this app.',
    links: [{ label: 'exercises-dataset on GitHub', url: 'https://github.com/hasaneyldrm/exercises-dataset' }],
    notice: EXERCISES_NOTICE,
  },
];
