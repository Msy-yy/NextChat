// Server-only fixtures. These describe a simulated support app, not robot operations.
import type { Entry, Product } from "./types";

function product(id: string, name: string, series: string, ...aliases: string[]): Product {
  return { id, name, series, aliases, active: true };
}

export const products: Product[] = [
  product("r1", "R1", "Humanoid", "R 1"),
  product("g1", "G1", "Humanoid", "G 1"),
  product("go2", "Go2", "Quadruped", "Go 2"),
  product("a2", "A2", "Quadruped", "A 2"),
  product("a2w", "A2W", "Quadruped", "A2-W", "A2 W"),
  product("h2", "H2", "Humanoid", "H 2"),
  product("h1", "H1", "Humanoid", "H 1"),
  product("b2", "B2", "Quadruped", "B 2"),
  product("b2w", "B2-W", "Quadruped", "B2W", "B2 W"),
];

// Use explicit scopes. A newly added model must not inherit old procedures.
const models = products.map((p) => p.id);
type Sample = Pick<Entry, "id" | "title" | "summary" | "mode" | "keywords" | "steps"> &
  Partial<Entry>;
function sample(section: string, guide: Sample): Entry {
  const source = [
    `${section}  ${guide.title}`,
    guide.summary,
    guide.warning ? `Notice: ${guide.warning}` : "",
    ...guide.steps.map((step, i) =>
      [`${i + 1}. ${step.title}`, step.body, step.check].filter(Boolean).join("\n"),
    ),
  ]
    .filter(Boolean)
    .join("\n\n");
  return {
    version: 1,
    products: [...models],
    codes: [],
    source,
    sourceName: "Demo support handbook.txt",
    section,
    visibility: "public",
    status: "published",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...guide,
  };
}

export const entries: Entry[] = [
  sample("1.1", {
    id: "device-logs",
    title: "Upload device logs",
    mode: "steps",
    keywords: ["device logs", "robot logs", "system logs", "log package", "log acquisition"],
    summary:
      "Open Device and select Upload device logs. Collection and upload are separate. Only “Upload successful” confirms that the package was sent.",
    warning: "Use the demo package only. Do not share personal details or real log files.",
    steps: [
      {
        title: "Open Device",
        body: "Select your robot in the demo app, then choose Upload device logs.",
        image: "/guides/device.svg",
      },
      {
        title: "Collect the package",
        body: "Choose Retrieve logs. Wait for “Log acquisition successful” before continuing.",
        check: "The package is ready but has not been sent.",
      },
      {
        title: "Select the file",
        body: "Choose Upload logs, select the sample package and confirm.",
        image: "/guides/upload.svg",
      },
      {
        title: "Verify the upload",
        body: "Look for “Upload successful” in the activity list.",
        check: "The selected package has a confirmation next to its name.",
      },
    ],
  }),
  sample("1.2", {
    id: "app-logs",
    title: "Upload app logs",
    mode: "steps",
    keywords: ["app logs", "application logs", "phone logs", "mobile logs", "app diagnostics"],
    summary:
      "Use Help in the demo app to send an app report. App logs describe the phone session, while device logs describe the robot.",
    warning: "Only preview the sample report. Exclude personal details.",
    steps: [
      {
        title: "Find the report",
        body: "Open Help and select App logs. Choose the sample phone session.",
      },
      {
        title: "Preview the selection",
        body: "Check that the report is labelled App logs and review its date.",
      },
      {
        title: "Upload the report",
        body: "Choose Send report and wait for “Report sent”.",
        image: "/guides/upload.svg",
        check: "The report is marked Sent.",
      },
    ],
  }),
  sample("2.1", {
    id: "app-connection",
    title: "Check the app connection",
    mode: "guided",
    keywords: [
      "app connection",
      "phone connection",
      "pair with app",
      "bluetooth",
      "app cannot find robot",
      "offline in app",
    ],
    summary: "Check the selected robot and the connection indicator in the demo app.",
    steps: [
      {
        title: "Confirm the selected model",
        body: "Open Device. Compare the selected model with the name on your product card.",
        image: "/guides/device.svg",
        check: "Do the two model names match?",
      },
      {
        title: "Look at the app link",
        body: "Open Connections and check whether the App row shows Connected.",
        image: "/guides/connect.svg",
        check: "Is the app link connected?",
      },
      {
        title: "Verify the latest update",
        body: "Open the device overview. Look for a current “Last seen” time.",
        image: "/guides/status.svg",
        check: "Does the overview show a recent update?",
      },
    ],
  }),
  sample("2.2", {
    id: "network-connection",
    title: "Check the Wi-Fi connection",
    mode: "guided",
    keywords: [
      "network connection",
      "wireless connection",
      "wi-fi",
      "wifi",
      "internet",
      "router",
      "network offline",
    ],
    summary: "Read the Wi-Fi status in the demo app and compare it with the network you expect.",
    warning: "Keep network passwords and names private.",
    steps: [
      {
        title: "Find network status",
        body: "Open Device, then Connections. Locate the Wi-Fi row.",
        image: "/guides/connect.svg",
        check: "Can you see the Wi-Fi row?",
      },
      {
        title: "Compare the network",
        body: "Check the displayed network locally. Do not share the network name here.",
        check: "Is that the intended network?",
      },
      {
        title: "Check the indicator",
        body: "Look for the Connected indicator beside the Wi-Fi row.",
        image: "/guides/status.svg",
        check: "Is Wi-Fi connected?",
      },
    ],
  }),
  sample("2.3", {
    id: "controller-connection",
    title: "Check the controller connection",
    mode: "guided",
    keywords: [
      "controller connection",
      "remote control",
      "handset",
      "gamepad",
      "joystick",
      "remote pairing",
    ],
    summary: "Read the controller link status in the demo app without operating the robot.",
    warning: "This check only uses status information. Do not test movement.",
    steps: [
      {
        title: "Find the controller",
        body: "Open Device, then Connections. Look for Controller in the list.",
        image: "/guides/connect.svg",
        check: "Is the controller listed?",
      },
      {
        title: "Read the link status",
        body: "Look for Connected beside the selected controller.",
        check: "Does the link show Connected?",
      },
    ],
  }),
  sample("3.1", {
    id: "battery-status",
    title: "Check battery status",
    mode: "steps",
    keywords: [
      "battery level",
      "remaining charge",
      "battery percentage",
      "power level",
      "battery status",
    ],
    summary:
      "The demo app shows the reported battery percentage on the Device overview. Check the update time before reading it.",
    steps: [
      {
        title: "Select your robot",
        body: "Open Device and check the model shown on the overview.",
        image: "/guides/device.svg",
      },
      {
        title: "Read the percentage",
        body: "Find Battery and check the “Last updated” time beside the reading.",
        image: "/guides/status.svg",
        check: "A current percentage is visible for the selected model.",
      },
    ],
  }),
  sample("3.2", {
    id: "version-info",
    title: "Find the firmware version",
    mode: "answer",
    keywords: [
      "firmware version",
      "software version",
      "version number",
      "device information",
      "system version",
    ],
    summary:
      "In the demo app, open Device → About. Read the Firmware version field for your selected robot. The app version is shown separately.",
    steps: [
      {
        title: "Check the label",
        body: "Look for Firmware version under About, next to the product name.",
        image: "/guides/device.svg",
      },
    ],
  }),
  sample("3.3", {
    id: "model-info",
    title: "Identify your robot model",
    mode: "answer",
    products: [],
    keywords: ["which model", "model name", "model number", "identify my robot", "find my model"],
    summary:
      "Check the product name on your order confirmation or the Device card in the demo app. You can select that model above the chat.",
    steps: [
      {
        title: "Use the product name",
        body: "The model is the short product name, such as G1 or Go2. You do not need to share your serial number.",
      },
    ],
  }),
  sample("4.1", {
    id: "demo-104",
    title: "DEMO-104 · Report pending",
    mode: "guided",
    products: ["g1", "r1"],
    codes: ["DEMO-104"],
    keywords: ["report pending", "pending report"],
    summary:
      "In this sample, the report is still in the outbox. Check its status before sending another copy.",
    steps: [
      {
        title: "Find the report",
        body: "Open Help → Reports and find the sample report in Outbox.",
        image: "/guides/upload.svg",
        check: "Can you see the report?",
      },
      {
        title: "Check delivery",
        body: "Look at the status next to the report name. A delivered report is marked Sent.",
        check: "Does the report show Sent?",
      },
    ],
  }),
  sample("4.2", {
    id: "demo-201",
    title: "DEMO-201 · Overview out of date",
    mode: "steps",
    products: ["a2", "a2w", "go2"],
    codes: ["DEMO-201"],
    keywords: ["overview out of date", "stale overview"],
    summary: "This example means the demo overview is showing an older snapshot.",
    steps: [
      {
        title: "Check the timestamp",
        body: "Find the time next to Last updated in the Device overview.",
        image: "/guides/status.svg",
      },
      {
        title: "Check the latest snapshot",
        body: "Select Refresh on the demo overview and compare the displayed times.",
        check: "The timestamp is current.",
      },
    ],
  }),
  sample("5.1", {
    id: "private-reference",
    title: "Internal sample reference",
    mode: "answer",
    visibility: "internal",
    keywords: ["staff-only reference"],
    codes: ["STAFF-900"],
    summary: "PRIVATE_SENTINEL_900",
    steps: [
      { title: "Internal test", body: "Only for checking permissions in the review console." },
    ],
  }),
  sample("5.2", {
    id: "pending-guide",
    title: "Preview a sample report",
    mode: "answer",
    status: "draft",
    keywords: ["report preview"],
    codes: ["DRAFT-901"],
    summary: "DRAFT_SENTINEL_901",
    steps: [{ title: "Check formatting", body: "Sample placeholder awaiting editorial review." }],
  }),
];
