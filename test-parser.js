const { parseCanaraStatement } = require('./parser');
const mockText = `Statement for A/c XXXXXXXXXX4096 between 01-Nov-2025 and 31-Mar-2026
Customer IdXXXXXX83
NameBALVINDER SINGH
Phone+919811956805
AddressF-  109  KATWARIA  SARAI  PH
NO 9811956805 NEW DELHI DELHI IN 110016
Branch Code19077
Branch NameDELHI DTC DEPOT SAROJINI
NAGAR
Product Code101
Product NameCANARA SB GENERAL
IFSC CodeCNRB0019077
AddressDTC  DEPOT  BUILDING,
DateParticularsDepositsWithdrawalsBalance
Opening Balance1,50,752.03
03-11-2025
UPI/CR/530784768830/SANDEE
P
Chq: 530784768830
152.001,50,904.03`;

const res = parseCanaraStatement(mockText);
console.log(JSON.stringify(res.accountDetails, null, 2));
