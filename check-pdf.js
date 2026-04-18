const fs = require('fs');
const pdfParse = require('pdf-parse');
async function run() {
  const dataBuffer = fs.readFileSync('sample.pdf');
  const data = await pdfParse(dataBuffer);
  console.log(data.text.substring(0, 2000));
}
run();
