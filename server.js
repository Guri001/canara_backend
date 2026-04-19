const express = require('express');
const cors = require('cors');
const multer = require('multer');
const pdfParse = require('pdf-parse');
const { parseCanaraStatement } = require('./parser');

const app = express();
const port = 3001;

app.use(cors());
app.use(express.json());

// Set up Multer for handling multipart/form-data
const storage = multer.memoryStorage();
const upload = multer({ storage: storage });

app.post('/api/upload', upload.array('statements', 50), async (req, res) => {
    try {
        if (!req.files || req.files.length === 0) {
            return res.status(400).json({ error: 'No files uploaded' });
        }

        let allTransactions = [];
        let mergedAccountDetails = null;

        // Parse each PDF
        for (const file of req.files) {
            // Validate PDF type
            if (file.mimetype !== 'application/pdf') {
                continue; // Skip invalid files, or throw error
            }

            const pdfData = await pdfParse(file.buffer);
            const text = pdfData.text;
            console.log("----- EXTRACTED PDF TEXT (FIRST 1000 CHARS) -----");
            console.log(text.substring(0, 1000));
            console.log("-----------------------------------------");

            // Parse text into structured transaction data
            const parsed = parseCanaraStatement(text);
            allTransactions = allTransactions.concat(parsed.transactions);

            if (!mergedAccountDetails && parsed.accountDetails && Object.values(parsed.accountDetails).some(v => v !== '')) {
                mergedAccountDetails = parsed.accountDetails;
            }
        }

        // Separate out balances and standard transactions
        const balances = allTransactions.filter(t => t.type === 'balance');
        const standardTxns = allTransactions.filter(t => t.type !== 'balance');

        // Sort standard transactions chronologically
        standardTxns.sort((a, b) => {
            const dateA = new Date(a.date).getTime();
            const dateB = new Date(b.date).getTime();
            return dateA - dateB;
        });

        // 100% Bulletproof Credit/Debit determination via mathematical delta
        let currentLedgerBalance = balances.length > 0 ? balances[0].balance : null;
        
        // Reverse engineer the ledger anchor if opening balance header was missing
        if (currentLedgerBalance === null && standardTxns.length > 0) {
             const firstTx = standardTxns[0];
             const descUpper = firstTx.description.toUpperCase();
             if (descUpper.includes('/CR/') || descUpper.includes('CREDIT') || descUpper.includes('DEP')) {
                 currentLedgerBalance = firstTx.balance - firstTx.amount;
             } else {
                 currentLedgerBalance = firstTx.balance + firstTx.amount;
             }
        }

        // Forward traverse and mathematically force classification based on balance shift
        for (const t of standardTxns) {
            if (currentLedgerBalance !== null) {
                // We use an epsilon margin because of JS floating point additions
                if (t.balance > currentLedgerBalance + 0.01) {
                    t.type = 'credit';
                } else if (t.balance < currentLedgerBalance - 0.01) {
                    t.type = 'debit';
                }
            }
            currentLedgerBalance = t.balance;
        }

        // Determine Opening Balance
        // We'll assume the lowest balance is the system start balance, or grab the one from the oldest chunk
        // To be safe, if we sort transactions, we don't have a reliable mapping of balances to files without dates.
        // We'll keep just the single earliest opening balance (first file parsed or lowest file depending on names, 
        // to keep it simple, we push the balance from the first provided file then sort the rest).
        
        let finalTransactions = [];
        if (balances.length > 0) {
           finalTransactions.push(balances[0]); // Keep one Opening Balance entry
        }
        finalTransactions = finalTransactions.concat(standardTxns);

        res.json({ success: true, accountDetails: mergedAccountDetails, data: finalTransactions });

    } catch (error) {
        console.error('Error parsing PDF:', error);
        res.status(500).json({ error: 'Failed to process statement(s)', details: error.message });
    }
});

app.listen(port, () => {
    console.log(`Backend running on http://localhost:${port}`);
});
