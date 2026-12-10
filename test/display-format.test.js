import test from 'node:test';
import assert from 'node:assert/strict';
import { arabicDisplayLocale, arabicNumberFormat, reportDateFormat } from '../mobile/src/display-format.js';

test('Arabic money, chart labels, and diagnostic counts explicitly use latn', () => {
 const format=arabicNumberFormat({maximumFractionDigits:2,numberingSystem:'arab'});
 assert.equal(format.resolvedOptions().numberingSystem,'latn');
 assert.match(format.format(-1234.56),/-1,234\.56/);
 assert.equal(new Intl.NumberFormat(arabicDisplayLocale).resolvedOptions().numberingSystem,'latn');
 assert.doesNotMatch(arabicNumberFormat({style:'currency',currency:'SAR'}).format(234.56),/[٠-٩۰-۹]/);
});

test('print date keeps Arabic month/day text but Western day and year digits', () => {
 const date=reportDateFormat(new Date(2026,11,8,13,24));
 assert.match(date,/8/);
 assert.match(date,/2026/);
 assert.match(date,/ديسمبر/);
 assert.doesNotMatch(date,/[٠-٩۰-۹]/);
});
