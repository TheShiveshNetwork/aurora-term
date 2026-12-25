#!/usr/bin/env node

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import WebSocket from "ws";

// Port of the WebView2 remote debugging port
const DEBUG_PORT = process.env.TAURI_DEBUG_PORT || "9222";

/** The connection to the webview, or the attempt to open one. */
let connection = null;
let messageId = 0;
const pendingRequests = new Map();

async function getWebSocketDebuggerUrl() {
  try {
    const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`);
    if (!res.ok) throw new Error(`HTTP error ${res.status}`);
    const targets = await res.json();

    // Find the page target (Tauri webview)
    const pageTarget = targets.find(t => t.type === "page" || t.url.includes("localhost"));
    if (pageTarget && pageTarget.webSocketDebuggerUrl) {
      return pageTarget.webSocketDebuggerUrl;
    }

    // Fallback: use first target with a ws debugger url
    const anyTarget = targets.find(t => t.webSocketDebuggerUrl);
    if (anyTarget) return anyTarget.webSocketDebuggerUrl;

    throw new Error("No debugging targets found");
  } catch (err) {
    throw new Error(`Failed to fetch targets from WebView2 remote debugging port ${DEBUG_PORT}: ${err.message}`);
  }
}

async function connect() {
  const socket = new WebSocket(await getWebSocketDebuggerUrl());

  socket.on("message", (data) => {
    const response = JSON.parse(data.toString());
    const request = pendingRequests.get(response.id);
    if (!request) return;
    pendingRequests.delete(response.id);
    if (response.error) request.reject(new Error(response.error.message));
    else request.resolve(response.result);
  });

  socket.on("close", () => {
    connection = null;
    for (const { reject } of pendingRequests.values()) reject(new Error("The app was closed"));
    pendingRequests.clear();
  });

  await new Promise((resolve, reject) => {
    socket.on("open", resolve);
    socket.on("error", reject);
  });
  return socket;
}

async function sendCdpCommand(method, params = {}) {
  connection ??= connect().catch((error) => {
    connection = null;
    throw error;
  });
  const socket = await connection;
  return new Promise((resolve, reject) => {
    const id = ++messageId;
    pendingRequests.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
}

/** Runs JavaScript in the page, and returns what it evaluates to. */
async function evaluate(expression) {
  const { result, exceptionDetails } = await sendCdpCommand("Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (exceptionDetails) {
    throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  }
  return result.value;
}

function onElement(selector, action) {
  return evaluate(`(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    if (!element) throw new Error("Element not found");
    return ${action};
  })()`);
}

function text(value) {
  return { content: [{ type: "text", text: value }] };
}

// Create the MCP Server
const server = new Server(
  {
    name: "tauri-mcp",
    version: "1.0.0",
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// Define tools
const TOOLS = [
  {
    name: "eval_js",
    description: "Evaluate arbitrary JavaScript code in the Tauri application window and return the result.",
    inputSchema: {
      type: "object",
      properties: {
        expression: {
          type: "string",
          description: "The JavaScript expression to evaluate (e.g., 'document.title' or 'useAgentStore.getState().status')",
        },
      },
      required: ["expression"],
    },
  },
  {
    name: "click_selector",
    description: "Click a DOM element in the Tauri webview matching the specified CSS selector.",
    inputSchema: {
      type: "object",
      properties: {
        selector: {
          type: "string",
          description: "CSS selector of the element to click (e.g., 'button.btn-primary')",
        },
      },
      required: ["selector"],
    },
  },
  {
    name: "get_dom",
    description: "Get the outer HTML content of the entire page or a specific selector.",
    inputSchema: {
      type: "object",
      properties: {
        selector: {
          type: "string",
          description: "Optional CSS selector to restrict output to (defaults to 'body')",
        },
      },
    },
  },
  {
    name: "take_screenshot",
    description: "Capture a screenshot of the Tauri app window as a PNG image.",
    inputSchema: {
      type: "object",
      properties: {},
    },
  },
];

server.setRequestHandler(ListToolsRequestSchema, async () => {
  return { tools: TOOLS };
});

async function callTool(name, args) {
  switch (name) {
    case "eval_js":
      return text(JSON.stringify(await evaluate(args.expression)) ?? "undefined");
    case "click_selector":
      await onElement(args.selector, "element.click()");
      return text("Clicked the element");
    case "get_dom":
      return text(await onElement(args.selector || "body", "element.outerHTML"));
    case "take_screenshot": {
      const { data } = await sendCdpCommand("Page.captureScreenshot", { format: "png" });
      return { content: [{ type: "image", data, mimeType: "image/png" }] };
    }
    default:
      throw new Error("Unknown tool");
  }
}

server.setRequestHandler(CallToolRequestSchema, async ({ params: { name, arguments: args = {} } }) => {
  try {
    return await callTool(name, args);
  } catch (error) {
    return { ...text(`${name} failed: ${error.message}`), isError: true };
  }
});

// Start the server
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Tauri WebView2 MCP Server running on stdio");
}

main().catch((err) => {
  console.error("Failed to start Tauri MCP server:", err);
  process.exit(1);
});
