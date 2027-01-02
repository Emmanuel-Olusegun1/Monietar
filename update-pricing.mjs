import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';

const file = process.argv[2];
if (!file) {
    console.error('Give the path to your pricing file.');
    process.exit(1);
}

const original = readFileSync(file, 'utf8');
if (original.includes('PlanVisual')) {
    console.log('Already updated. Nothing changed.');
    process.exit(0);
}

let code = original.replace(/\r\n/g, '\n');

const edits = [
    ['Import the visual', /import \{ motion \} from 'framer-motion';/, (m) => `${m}\nimport PlanVisual from './PlanVisual';`],
    ['Add the visual', /([ \t]*)<ul className="mt-7 flex-1 space-y-3">/, (m, space) => `${space}<PlanVisual plan={key} />\n\n${m}`],
    ['Square the badge', /rounded-full (bg-gray-100)/, (m, rest) => rest],
    ['Remove the shadow', / shadow-2xl/, () => ''],
    ['Fix PIN/OTP reload', /const handleAuthorization = async \(\) => \{/, () => 'const handleAuthorization = async (event: React.FormEvent) => {\n    event.preventDefault();\n'],
    ['Fix XOF checkout', /setPaymentMethod\('bank_transfer'\);/, () => "setPaymentMethod(currency === 'NGN' ? 'bank_transfer' : 'card');"],
];

for (const [name, find, put] of edits) {
    if (!find.test(code)) {
        console.error(`Could not find the spot for: ${name}. Your file was not changed.`);
        process.exit(1);
    }
    code = code.replace(find, put);
    console.log(`Done: ${name}`);
}

copyFileSync(file, `${file}.backup`);
writeFileSync(file, original.includes('\r\n') ? code.replace(/\n/g, '\r\n') : code);
console.log(`Saved. Your old version is at ${file}.backup`);
