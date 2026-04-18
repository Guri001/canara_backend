const PDFDocument = require('pdfkit');
const fs = require('fs');

const doc = new PDFDocument();
doc.pipe(fs.createWriteStream('sample.pdf'));
doc.fontSize(12).text(`Opening Balance           1,50,752.03

03-11-2025  UPI/CR/530784768830/SANDEEP
/SBIN/**39489@PTSBI/NA//PTM
D8D3F21EB4454344AF1FC1785
928CF2D/03/11/2025 07:06:05
Chq: 530784768830        152.00        1,50,904.03

03-11-2025  UPI/DR/693257515537/R K
SERVI/YESB/**69D04@PAYTM/
NA//PTMDA14EFD5F1047D18
D3D874157333D3F/03/11/2025
07:19:22
Chq: 693257515537        59.00         1,50,845.03`);
doc.end();
console.log('sample.pdf generated');
