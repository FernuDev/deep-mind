import { join } from "node:path";
import { readConfig } from "./utils";

export async function fetchData(url: string): Promise<string> {
	return "";
}

export class DataService {
	constructor(private base: string) {}
}

export type Config = { host: string; port: number };

export const DEFAULT_CONFIG = { host: "localhost", port: 3000 };

export const handler = async (req: Request) => {
	return new Response("ok");
};

function internal(): void {}
