import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { classify } from "./mock-ai.mjs";

const html = await readFile(new URL("./index.html", import.meta.url));

function json(response, status, body) {
	response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
	response.end(JSON.stringify(body));
}

async function handleTriage(request, response) {
	const chunks = [];
	for await (const chunk of request) chunks.push(chunk);

	let body;

	try {
		body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
	} catch {
		return json(response, 400, { "status": "invalid_input" });
	}

	if (body === null || typeof body !== "object" || Array.isArray(body)) {
		return json(response, 400, { "status": "invalid_input" });
	}

	if (typeof body.text !== "string") {
		return json(response, 400, { "status": "invalid_input" });
	}

	if (body.text.length === 0) {
		return json(response, 400, { "status": "invalid_input" });
	}

	let timeoutId;
	try {
		const timeout = new Promise((_, reject) => {
			timeoutId = setTimeout(() => {
				reject(new Error("TIMEOUT"));
			}, 300);
		});

		const result = await Promise.race([classify(body.text), timeout]);
		if (typeof result !== "string") {
			return json(response, 200, { "status": "manual_review", "topic": null, "draft": null });
		}

		data = JSON.parse(result);

		if (data === null || typeof data !== "object" || Array.isArray(data)) {
			return json(response, 200, { "status": "manual_review", "topic": null, "draft": null });
		}

		if (!["delivery", "pricing", "other"].includes(data.topic)) {
			return json(response, 200, { "status": "manual_review", "topic": null, "draft": null });
		}

		return json(response, 200, { status: "ready", ...data });
	} catch {
		return json(response, 200, { "status": "manual_review", "topic": null, "draft": null });
	} finally {
		clearTimeout(timeoutId);
	}
}

createServer(async (request, response) => {
	if (request.method === "GET" && request.url === "/") {
		response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
		response.end(html);
		return;
	}
	if (request.method !== "POST" || request.url !== "/api/triage") {
		return json(response, 404, { status: "not_found" });
	}
	try {
		await handleTriage(request, response);
	} catch {
		json(response, 500, { status: "server_error" });
	}
}).listen(Number(process.env.PORT || 3000), "127.0.0.1");
