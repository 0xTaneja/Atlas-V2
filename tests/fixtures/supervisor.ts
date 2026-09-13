import { supervise } from "../../server/production";
const [folder, mode] = process.argv.slice(2);
const service = `
const {spawn}=require('node:child_process');
const fs=require('node:fs');
const grandchild=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore'});
fs.writeFileSync(require('node:path').join(process.argv[1],'pids.json'),JSON.stringify([process.pid,grandchild.pid]));
setInterval(()=>{},1000);
`;
const commands = [
  { name: "fixture", command: process.execPath, args: ["-e", service, folder] },
];
if (mode === "failure")
  commands.push({
    name: "failure",
    command: process.execPath,
    args: ["-e", "setTimeout(()=>process.exit(2),700)"],
  });
process.exitCode = await supervise(commands, 1000);
