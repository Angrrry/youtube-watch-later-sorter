import { copyFile, mkdir, readFile, readdir } from "node:fs/promises";
import path from "node:path";

const rootDir = process.cwd();
const readJson = async (filePath) => JSON.parse(await readFile(filePath, "utf8"));
const manifest = await readJson(path.join(rootDir, "manifest.json"));
const packageJson = await readJson(path.join(rootDir, "package.json"));

const version = manifest.version;
const packageName = packageJson.name;
const artifactsDir = path.join(rootDir, "web-ext-artifacts");
const distDir = path.join(rootDir, "dist");
const expectedZipSuffix = `-${version}.zip`;
const zipFiles = (await readdir(artifactsDir)).filter((file) => file.endsWith(".zip"));
const zipFile = zipFiles.find((file) => file.endsWith(expectedZipSuffix)) || zipFiles[0];

if (!zipFile) {
  throw new Error("No built zip artifact found in web-ext-artifacts.");
}

await mkdir(distDir, { recursive: true });
const sourcePath = path.join(artifactsDir, zipFile);
const targetPath = path.join(distDir, `${packageName}-${version}-unsigned.xpi`);
await copyFile(sourcePath, targetPath);

console.log(`Wrote ${targetPath}`);
