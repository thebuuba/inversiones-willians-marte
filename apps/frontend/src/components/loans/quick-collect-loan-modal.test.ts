import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const modalSource = readFileSync(
  new URL('./quick-collect-loan-modal.tsx', import.meta.url),
  'utf8',
);
const loanDetailSource = readFileSync(
  new URL('./loan-detail-page.tsx', import.meta.url),
  'utf8',
);
const clientLoansTabSource = readFileSync(
  new URL('../clients/client-loans-tab.tsx', import.meta.url),
  'utf8',
);

test('QuickCollectLoanModal uses Radix Dialog with Polymet modal styling and loading/error states', () => {
  assert.match(modalSource, /import \* as Dialog from '@radix-ui\/react-dialog'/);
  assert.match(modalSource, /<Dialog\.Root/);
  assert.match(modalSource, /<Dialog\.Portal>/);
  assert.match(modalSource, /<Dialog\.Overlay/);
  assert.match(modalSource, /<Dialog\.Content/);
  assert.match(modalSource, /rounded-\[20px\]/);
  assert.match(modalSource, /shadow-modal/);
  assert.match(modalSource, /iwm-client-hero-gradient/);
  assert.match(modalSource, /\bSkeletonBone\b/);
  assert.match(modalSource, /Reintentar/);
});

test('QuickCollectLoanModal integrates due breakdown, recent-payment guard, payment creation and receipt flow', () => {
  assert.match(modalSource, /\bgetLoanDueBreakdown\b/);
  assert.match(modalSource, /\bfindRecentPayment\b/);
  assert.match(modalSource, /\bRecentPaymentBanner\b/);
  assert.match(modalSource, /\bRecentPaymentConfirmModal\b/);
  assert.match(modalSource, /\bcreatePayment\b/);
  assert.match(modalSource, /\binvalidateAfterLoanMutation\b/);
  assert.match(modalSource, /\bLoanPaymentReceiptModal\b/);
  assert.match(modalSource, /Cobro avanzado/);
  assert.match(modalSource, /advancedHref \?\? `\/prestamos\/cobrar\?loanId=/);
});

test('QuickCollectLoanModal never wraps DatePickerInput inside a label', () => {
  assert.match(modalSource, /\bDatePickerInput\b/);
  assert.doesNotMatch(
    modalSource,
    /<label[^>]*>(?:(?!<\/label>)[\s\S])*?<DatePickerInput/,
  );
});

test('QuickCollectLoanModal follows Polymet tokens without hardcoded colors, alert(), confirm() or broken UTF-8', () => {
  assert.doesNotMatch(modalSource, /bg-text-primary/);
  assert.doesNotMatch(modalSource, /bg-black/);
  assert.doesNotMatch(
    modalSource,
    /#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})\b/i,
  );
  assert.doesNotMatch(modalSource, /alert\(/);
  assert.doesNotMatch(modalSource, /confirm\(/);
  assert.doesNotMatch(
    modalSource,
    /\uFFFD|\u00C3[\u00A1\u00A9\u00AD\u00B3\u00BA\u00B1]|\u00E2\u20AC/,
  );
});

test('LoanDetailPage imports and renders QuickCollectLoanModal with onPaymentRecorded and advancedHref', () => {
  assert.match(
    loanDetailSource,
    /import \{ QuickCollectLoanModal \} from '\.\/quick-collect-loan-modal'/,
  );
  assert.match(
    loanDetailSource,
    /<QuickCollectLoanModal[\s\S]*?advancedHref=\{collectHref\}[\s\S]*?onPaymentRecorded=\{loadLoan\}[\s\S]*?\/>/,
  );
});

test('ClientLoansTab imports and renders QuickCollectLoanModal with onPaymentRecorded and advancedHref', () => {
  assert.match(
    clientLoansTabSource,
    /import \{ QuickCollectLoanModal \} from '@\/components\/loans\/quick-collect-loan-modal'/,
  );
  assert.match(
    clientLoansTabSource,
    /<QuickCollectLoanModal[\s\S]*?advancedHref=\{quickCollectLoanId \? `\/prestamos\/cobrar\?loanId=\$\{quickCollectLoanId\}` : undefined\}[\s\S]*?onPaymentRecorded=\{onPaymentRecorded\}[\s\S]*?\/>/,
  );
});
