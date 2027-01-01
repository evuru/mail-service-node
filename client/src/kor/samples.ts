import type { CodeSample } from './ui/CodeBlock';

// Code samples shared by the landing page and the docs.
// v1 samples run against the live API today; v2 samples show the planned API.

// API host. The marketing site and dashboard may live elsewhere (mail.kornekt.com is pending).
export const BASE_URL = 'https://send.kornekt.com';

export const v1SendSamples: CodeSample[] = [
  {
    label: 'cURL',
    code: `curl -X POST ${BASE_URL}/v1/send \\
  -H "X-API-KEY: $KORSEND_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "template_slug": "welcome-email",
    "recipient": "ada@example.com",
    "alias": "hello",
    "data": { "user_name": "Ada" }
  }'`,
  },
  {
    label: 'Node.js',
    code: `const res = await fetch("${BASE_URL}/v1/send", {
  method: "POST",
  headers: {
    "X-API-KEY": process.env.KORSEND_API_KEY,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    template_slug: "welcome-email",
    recipient: "ada@example.com",
    alias: "hello",
    data: { user_name: "Ada" },
  }),
});

const { success, messageId } = await res.json();`,
  },
  {
    label: 'Python',
    code: `import os, requests

res = requests.post(
    "${BASE_URL}/v1/send",
    headers={"X-API-KEY": os.environ["KORSEND_API_KEY"]},
    json={
        "template_slug": "welcome-email",
        "recipient": "ada@example.com",
        "alias": "hello",
        "data": {"user_name": "Ada"},
    },
)
print(res.json())  # {"success": True, "messageId": "..."}`,
  },
  {
    label: 'PHP',
    code: `$ch = curl_init("${BASE_URL}/v1/send");
curl_setopt_array($ch, [
  CURLOPT_POST => true,
  CURLOPT_RETURNTRANSFER => true,
  CURLOPT_HTTPHEADER => [
    "X-API-KEY: " . getenv("KORSEND_API_KEY"),
    "Content-Type: application/json",
  ],
  CURLOPT_POSTFIELDS => json_encode([
    "template_slug" => "welcome-email",
    "recipient" => "ada@example.com",
    "data" => ["user_name" => "Ada"],
  ]),
]);
$response = json_decode(curl_exec($ch), true);`,
  },
  {
    label: 'Go',
    code: `body := strings.NewReader(\`{
  "template_slug": "welcome-email",
  "recipient": "ada@example.com",
  "data": { "user_name": "Ada" }
}\`)
req, _ := http.NewRequest("POST", "${BASE_URL}/v1/send", body)
req.Header.Set("X-API-KEY", os.Getenv("KORSEND_API_KEY"))
req.Header.Set("Content-Type", "application/json")
res, err := http.DefaultClient.Do(req)`,
  },
];

export const v1RawSamples: CodeSample[] = [
  {
    label: 'cURL',
    code: `curl -X POST ${BASE_URL}/v1/send/raw \\
  -H "X-API-KEY: $KORSEND_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "recipient": "ada@example.com",
    "subject": "Your order shipped",
    "html": "<p>It is on the way.</p>",
    "from_name": "Acme Orders"
  }'`,
  },
  {
    label: 'Node.js',
    code: `await fetch("${BASE_URL}/v1/send/raw", {
  method: "POST",
  headers: { "X-API-KEY": process.env.KORSEND_API_KEY, "Content-Type": "application/json" },
  body: JSON.stringify({
    recipient: "ada@example.com",
    subject: "Your order shipped",
    html: "<p>It is on the way.</p>",
  }),
});`,
  },
];

export const v1Response = `{
  "success": true,
  "messageId": "<4ef9a417-5c1e-4d2a@acme.com>"
}`;

export const v2EmailSample: CodeSample[] = [
  {
    label: 'cURL',
    code: `curl -X POST ${BASE_URL}/v2/emails \\
  -H "Authorization: Bearer $KORSEND_API_KEY" \\
  -H "Idempotency-Key: order-1042-receipt" \\
  -H "Content-Type: application/json" \\
  -d '{
    "from": "Acme <billing@acme.com>",
    "to": ["ada@example.com"],
    "template": { "id": "receipt", "version": 3, "variables": { "amount": "₦5,000" } },
    "tags": [{ "name": "category", "value": "receipt" }]
  }'`,
  },
  {
    label: 'Node.js',
    code: `await fetch("${BASE_URL}/v2/emails", {
  method: "POST",
  headers: {
    Authorization: \`Bearer \${process.env.KORSEND_API_KEY}\`,
    "Idempotency-Key": "order-1042-receipt",
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    from: "Acme <billing@acme.com>",
    to: ["ada@example.com"],
    template: { id: "receipt", version: 3, variables: { amount: "₦5,000" } },
  }),
});
// → { "id": "4ef9a417-5c1e-4d2a-9b6f-2f3c8a1d7e10" }`,
  },
];

export const v2MessageSample: CodeSample[] = [
  {
    label: 'WhatsApp',
    code: `curl -X POST ${BASE_URL}/v2/messages \\
  -H "Authorization: Bearer $KORSEND_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "channel": "whatsapp",
    "to": "+2348012345678",
    "whatsapp_template": { "name": "otp", "language": "en", "parameters": ["482913"] }
  }'`,
  },
  {
    label: 'SMS',
    code: `curl -X POST ${BASE_URL}/v2/messages \\
  -H "Authorization: Bearer $KORSEND_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{ "channel": "sms", "to": "+2348012345678", "text": "Your code is 482913" }'`,
  },
  {
    label: 'Telegram',
    code: `curl -X POST ${BASE_URL}/v2/messages \\
  -H "Authorization: Bearer $KORSEND_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{ "channel": "telegram", "to": "@ada", "text": "Your table is ready" }'`,
  },
  {
    label: 'Your phones',
    code: `curl -X POST ${BASE_URL}/v2/messages \\
  -H "Authorization: Bearer $KORSEND_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{ "channel": "sms", "provider": "device", "to": "+2348012345678", "text": "Your order is on the way" }'`,
  },
];
