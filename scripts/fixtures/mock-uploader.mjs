/*
 * CR-52 验证夹具：模拟 PicGo/PicList 兼容上传器。
 * 成功时stdout输出 http(s) URL；--fail 模拟断网/上传器失效；--record=<path> 落调用记录。
 * 不访问网络，不读取凭据，仅供真实 Tauri 桌面窗口验证使用。
 */
import fs from "node:fs";

const args = process.argv.slice(2);
const record = args.find((a) => a.startsWith("--record="))?.slice("--record=".length);
const file = args.find((a) => !a.startsWith("--"));

if (record) {
  fs.writeFileSync(record, JSON.stringify({ file, args }, null, 2), "utf8");
}
if (args.includes("--fail")) {
  console.error("mock uploader failure");
  process.exit(1);
}
const name = (file || "image.png").replace(/\\/g, "/").split("/").pop();
console.log(`https://img.example.test/${name}`);
