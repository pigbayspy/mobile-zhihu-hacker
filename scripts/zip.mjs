// 打包 dist 为 zip，供上传 Edge Add-ons / GitHub Release 归档
// 产物文件名带版本号后缀，如 zhihu-mobile-web-enhancer-1.3.0.zip
// 使用纯 JS 的 adm-zip（零依赖），本地与 CI 跨平台行为一致
import AdmZip from "adm-zip";
import { mkdirSync, rmSync, existsSync, readFileSync } from "node:fs";

const { version } = JSON.parse(readFileSync("package.json", "utf-8"));

const outDir = "release";
const zipPath = `${outDir}/zhihu-mobile-web-enhancer-${version}.zip`;

mkdirSync(outDir, { recursive: true });
if (existsSync(zipPath)) rmSync(zipPath);

// dist 的内容平铺到 zip 根目录（与 Edge Add-ons 上传要求一致）
const zip = new AdmZip();
zip.addLocalFolder("dist");
zip.writeZip(zipPath);

console.log(`已生成 ${zipPath}`);
