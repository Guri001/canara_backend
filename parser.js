/**
 * Parses raw text extracted from a Canara Bank PDF statement.
 * Format specifically maps:
 * Date -> Particulars (Multi-line) -> Deposits OR Withdrawals -> Balance
 */
function parseCanaraStatement(rawText) {
    const lines = rawText.split('\n').map(line => line.trim()).filter(line => line.length > 0);
    const transactions = [];
    const accountDetails = { name: '', accountNo: '', branch: '', ifsc: '' };

    // Helper functions
    const isDateLine = (line) => /^\d{2}-\d{2}-\d{4}/.test(line); // Matches like "03-11-2025"
    const isAmountLine = (line) => /[\d,]+\.\d{2}/.test(line); // Checks if there's a formatted amount like 152.00 or 1,50,904.03
    const extractNumbers = (line) => line.match(/[\d,]+\.\d{2}/g);
    const parseNumber = (numStr) => parseFloat(numStr.replace(/,/g, ''));
    const parseDateToISO = (dateStr) => {
        const [day, month, year] = dateStr.split('-');
        return `${year}-${month}-${day}`;
    };

    let currentTransaction = null;
    let openingBalanceProcessed = false;

    for (let i = 0; i < lines.length; i++) {
        let line = lines[i];

        // 0. Account Details Extraction
        if (!accountDetails.name && /^(Name|Customer Name)/i.test(line)) {
            accountDetails.name = line.replace(/^(Name|Customer Name)\s*[:\-]?\s*/i, '').trim();
        }
        if (!accountDetails.accountNo && /(?:Statement for A\/c|A\/c No|Account No|Account Number)\s*[:\-]?\s*(\S+)/i.test(line)) {
            const match = line.match(/(?:Statement for A\/c|A\/c No|Account No|Account Number)\s*[:\-]?\s*(\S+)/i);
            if (match && match[1]) accountDetails.accountNo = match[1].trim();
        }
        if (!accountDetails.branch && /^Branch Name/i.test(line)) {
            accountDetails.branch = line.replace(/^Branch Name\s*[:\-]?\s*/i, '').split('  ')[0].trim();
        }
        if (!accountDetails.ifsc && /^IFSC Code/i.test(line)) {
            accountDetails.ifsc = line.replace(/^IFSC Code\s*[:\-]?\s*/i, '').trim();
        }

        // 1. Handle Opening Balance
        if (!openingBalanceProcessed && line.toLowerCase().includes('opening balance')) {
            const numbers = extractNumbers(line);
            let balance = 0;
            if (numbers && numbers.length > 0) {
                // Balance is always the last number
                balance = parseNumber(numbers[numbers.length - 1]);
            } else {
                // Number might be on the next line
                let j = i + 1;
                while (j < lines.length && !isAmountLine(lines[j]) && !isDateLine(lines[j])) j++;
                if (j < lines.length && isAmountLine(lines[j]) && !isDateLine(lines[j])) {
                    const nextNums = extractNumbers(lines[j]);
                    if (nextNums) balance = parseNumber(nextNums[nextNums.length - 1]);
                }
            }

            transactions.push({
                date: null,
                description: 'Opening Balance',
                type: 'balance',
                amount: 0,
                balance: balance
            });
            openingBalanceProcessed = true;
            continue;
        }

        // 2. Start of a Transaction (Matches Date DD-MM-YYYY)
        if (isDateLine(line)) {
            // First, if there's an ongoing transaction that hasn't completed extraction, push it 
            // (though normally it's completed before the next date)
            if (currentTransaction) {
                finalizeTransaction(currentTransaction, transactions);
            }

            const dateStr = line.substring(0, 10);
            const remainder = line.substring(10).trim();
            
            currentTransaction = {
                date: parseDateToISO(dateStr),
                rawDescriptionLines: [],
                extracted: false, // Flag when amounts are found
                type: null,
                amount: null,
                balance: null
            };

            // It might contain the whole thing on one line (rare) or just description
            if (isAmountLine(remainder) && (!remainder.toUpperCase().startsWith('UPI') && !remainder.toUpperCase().startsWith('CHQ'))) {
                // Extremely rare for the description + amounts to be on date line clearly
                const nums = extractNumbers(remainder);
                if (nums && nums.length >= 2) {
                   currentTransaction.balance = parseNumber(nums[nums.length-1]);
                   currentTransaction.amount = parseNumber(nums[nums.length-2]);
                   currentTransaction.rawDescriptionLines.push(remainder.replace(/[\d,]+\.\d{2}/g, '').trim());
                   currentTransaction.extracted = true;
                } else {
                   currentTransaction.rawDescriptionLines.push(remainder);
                }
            } else {
                if (remainder) currentTransaction.rawDescriptionLines.push(remainder);
            }
            continue;
        }

        // 3. Middle of Transaction Tracking
        if (currentTransaction && !currentTransaction.extracted) {
            const hasAmount = isAmountLine(line);
            
            if (hasAmount) {
                // Two possibilities: 
                // 1. Text followed by amounts e.g. "Chq: 530784768830 152.00 1,50,904.03"
                // 2. Just amounts e.g. "152.00 1,50,904.03"
                // 3. Or mixed numbers where only the last two with format \d+\.\d{2} are the target
                
                const nums = extractNumbers(line);
                if (nums && nums.length >= 2) { // Need at least amount and balance
                    currentTransaction.balance = parseNumber(nums[nums.length - 1]);
                    // Amount is the second-to-last matched number
                    currentTransaction.amount = parseNumber(nums[nums.length - 2]);
                    
                    // Add any text that isn't the number or chq numbers pattern
                    // Example line: "Chq: 530784768830        152.00        1,50,904.03"
                    const descPart = line.replace(/[\d,]+\.\d{2}/g, '').trim();
                    if (descPart) {
                        currentTransaction.rawDescriptionLines.push(descPart);
                    }
                    
                    finalizeTransaction(currentTransaction, transactions);
                    currentTransaction = null;
                } else if (nums && nums.length === 1) {
                     // Odd case where only 1 amount formatting matches.
                     // It could be either just depositing/withdrawal or just balance, not both correctly formatted.
                     // Fallback check next line just in case, or store as partial
                     currentTransaction.rawDescriptionLines.push(line); 
                } else {
                     currentTransaction.rawDescriptionLines.push(line);
                }
            } else {
                currentTransaction.rawDescriptionLines.push(line);
            }
        }
    }

    // Push last if it was somehow dangling
    if (currentTransaction && !currentTransaction.extracted) {
         // Attempt to extract from its accumulated string if possible
         const allText = currentTransaction.rawDescriptionLines.join(' ');
         const nums = extractNumbers(allText);
         if (nums && nums.length >= 2) {
             currentTransaction.balance = parseNumber(nums[nums.length - 1]);
             currentTransaction.amount = parseNumber(nums[nums.length - 2]);
         }
         finalizeTransaction(currentTransaction, transactions);
    }

    return { accountDetails, transactions };
}

function finalizeTransaction(t, parsedList) {
    if (t.extracted) return; // Prevent double pushing
    
    let fullDesc = t.rawDescriptionLines.join('\n').trim();
    
    // Determine type (credit / debit)
    // As per user rule: either deposit OR withdrawal exists. We determine type by looking at CR/DR in the text.
    let type = 'unknown'; // Fallback
    const descUpper = fullDesc.toUpperCase();
    if (descUpper.includes('/CR/')) {
        type = 'credit';
    } else if (descUpper.includes('/DR/')) {
        type = 'debit';
    } else if (t.amount > 0 && t.balance > 0) {
       // Look at previous balance if needed, but CR/DR is the reliable marker for Canara Bank UPI
    }

    parsedList.push({
        date: t.date,
        description: fullDesc,
        type: type,
        amount: t.amount,
        balance: t.balance
    });
    
    t.extracted = true;
}

module.exports = { parseCanaraStatement };
