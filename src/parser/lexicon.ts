/**
 * Keyword dictionaries for English, Hinglish (romanised Hindi/Gujarati), Hindi (Devanagari) and Gujarati.
 * Phrases are matched against lowercased, space-joined tokens.
 */

export const CATEGORY_WORDS: Record<string, string[]> = {
  fuel: ['petrol', 'diesel', 'fuel', 'cng', 'पेट्रोल', 'डीजल', 'પેટ્રોલ', 'ડીઝલ'],
  food: [
    'food', 'lunch', 'dinner', 'breakfast', 'restaurant', 'hotel', 'cafe', 'coffee', 'tea', 'chai', 'snacks', 'swiggy', 'zomato',
    'nashta', 'khana', 'khane', 'jamvanu', 'खाना', 'खाने', 'नाश्ता', 'चाय', 'जमण', 'નાસ્તો', 'જમવાનું', 'ચા', 'જમણ',
  ],
  groceries: [
    'grocery', 'groceries', 'vegetables', 'veggies', 'sabji', 'sabzi', 'shaak', 'milk', 'doodh', 'dudh', 'kirana', 'ration', 'fruits',
    'सब्जी', 'सब्ज़ी', 'दूध', 'किराना', 'राशन', 'फल', 'શાક', 'શાકભાજી', 'દૂધ', 'કરિયાણું', 'ફળ',
  ],
  rent: ['rent', 'house rent', 'kiraya', 'bhadu', 'किराया', 'ભાડું'],
  transport: ['auto', 'rickshaw', 'taxi', 'cab', 'uber', 'ola', 'rapido', 'bus', 'train', 'metro', 'ticket', 'parking', 'toll', 'ऑटो', 'बस', 'रिक्शा', 'ઓટો', 'રીક્ષા', 'બસ'],
  bills: [
    'electricity', 'bijli', 'light bill', 'bill', 'recharge', 'mobile', 'wifi', 'internet', 'broadband', 'gas', 'cylinder', 'water bill', 'dth',
    'बिजली', 'रिचार्ज', 'बिल', 'गैस', 'લાઇટ', 'વીજળી', 'રિચાર્જ', 'બિલ', 'ગેસ',
  ],
  shopping: ['shopping', 'clothes', 'kapde', 'shoes', 'amazon', 'flipkart', 'meesho', 'कपड़े', 'जूते', 'કપડાં', 'બુટ'],
  health: ['medicine', 'medicines', 'doctor', 'hospital', 'dawai', 'dawa', 'pharmacy', 'chemist', 'दवाई', 'दवा', 'डॉक्टर', 'દવા', 'ડોક્ટર', 'દવાખાનું'],
  education: ['fees', 'fee', 'school', 'tuition', 'college', 'books', 'फीस', 'स्कूल', 'ફી', 'શાળા', 'ટ્યુશન'],
  entertainment: ['movie', 'cinema', 'netflix', 'hotstar', 'prime', 'game', 'picnic', 'फिल्म', 'ફિલ્મ'],
  family: ['gift', 'gifts', 'shagun', 'donation', 'mandir', 'temple', 'दान', 'शगुन', 'મંદિર', 'દાન', 'ભેટ'],
  salary: ['salary', 'pagar', 'tankhwah', 'वेतन', 'तनख्वाह', 'पगार', 'પગાર', 'વેતન'],
  business: ['sale', 'sales', 'bikri', 'dhandha', 'business', 'business income', 'बिक्री', 'धंधा', 'વેચાણ', 'ધંધો'],
  interest: ['interest', 'byaj', 'ब्याज', 'વ્યાજ'],
}

export const INCOME_CATEGORIES = new Set(['salary', 'business', 'interest'])

export const WORDS = {
  lend: ['lent', 'lend', 'loaned', 'gave loan', 'given loan', 'loan diya', 'udhar diya', 'udhaar diya', 'udhar diye', 'उधार दिया', 'उधार दिए', 'ઉધાર આપ્યા', 'ઉછીના આપ્યા', 'udhar aapya', 'udhar apya', 'uchina aapya'],
  borrow: [
    'borrowed', 'borrow', 'took loan', 'taken loan', 'loan liya', 'udhar liya', 'udhaar liya', 'udhar liye',
    'उधार लिया', 'उधार लिए', 'ઉધાર લીધા', 'ઉછીના લીધા', 'udhar lidha', 'uchina lidha',
  ],
  returned: [
    'returned', 'paid back', 'gave back', 'repaid', 'wapas diya', 'wapas diye', 'wapas kiya', 'wapas kiye', 'lautaya', 'lautaye',
    'वापस दिया', 'वापस दिए', 'वापस किए', 'लौटाया', 'लौटाए', 'પાછા આપ્યા', 'પરત આપ્યા', 'પાછા', 'pacha aapya', 'pacha apya', 'parat aapya',
  ],
  income: [
    'received', 'receive', 'got', 'income', 'earned', 'credited', 'mila', 'mile', 'mili', 'aaya', 'aaye',
    'मिला', 'मिले', 'आया', 'आए', 'મળ્યા', 'મળ્યો', 'આવ્યા', 'malya', 'aavya',
  ],
  expense: [
    'spent', 'spend', 'paid', 'pay', 'bought', 'buy', 'purchased', 'expense', 'kharch', 'kharcha', 'kharche', 'diya', 'diye', 'liya', 'liye', 'bhara',
    'खर्च', 'खर्चा', 'दिए', 'दिया', 'खरीदा', 'भरा', 'ખર્ચ', 'ખર્ચ્યા', 'આપ્યા', 'ચૂકવ્યા', 'ખરીદ્યું', 'ભર્યા', 'kharchya', 'aapya', 'apya', 'bharya',
  ],
  give: ['gave', 'give', 'paid', 'sent', 'diya', 'diye', 'bheje', 'दिया', 'दिए', 'भेजे', 'આપ્યા', 'મોકલ્યા', 'aapya', 'apya'],
  transfer: ['transfer', 'transferred', 'moved', 'move'],
  withdraw: ['withdrew', 'withdraw', 'withdrawn', 'atm', 'nikale', 'nikala', 'निकाले', 'निकाला', 'ઉપાડ્યા'],
  deposit: ['deposited', 'deposit', 'jama kiya', 'jama kiye', 'जमा किए', 'जमा किया', 'જમા કર્યા'],
  budget: ['budget', 'budgets', 'bajet', 'बजट', 'બજેટ'],
  remove: ['remove', 'delete', 'clear', 'no', 'hatao', 'hata do', 'हटाओ', 'हटा दो', 'કાઢો', 'કાઢી નાખો'],
  undo: ['undo', 'cancel', 'delete', 'delete last', 'delete it', 'remove', 'remove last', 'hatao', 'galat', 'हटाओ', 'रद्द', 'ગલત', 'કાઢી નાખો', 'રદ'],
  change: ['change it to', 'make it', 'change to', 'actually', 'correct it to', 'nahi', 'not', 'नहीं', 'નહીં'],
  today: ['today', 'aaj', 'आज', 'આજે', 'આજ'],
  yesterday: ['yesterday', 'kal', 'कल', 'ગઈકાલે', 'કાલે'],
  dayBefore: ['day before yesterday', 'parso', 'परसों', 'પરમ દિવસે'],
  question: ['how much', 'how many', 'kitna', 'kitne', 'kitni', 'कितना', 'कितने', 'कितनी', 'કેટલા', 'કેટલું', 'who owes', 'kaun', 'कौन', 'કોણ', 'what is my', 'show', 'balance', 'total'],
}

export const ACCOUNT_WORDS: Record<'cash' | 'upi' | 'card' | 'bank', string[]> = {
  cash: ['cash', 'nakad', 'nakadi', 'rokda', 'नकद', 'कैश', 'रोकड़', 'રોકડ', 'રોકડા', 'કેશ'],
  upi: ['upi', 'gpay', 'google pay', 'phonepe', 'phone pe', 'paytm', 'bhim'],
  card: ['card', 'credit card', 'कार्ड', 'કાર્ડ'],
  bank: ['bank', 'account', 'sbi', 'hdfc', 'icici', 'axis', 'kotak', 'pnb', 'bob', 'बैंक', 'બેંક'],
}

/** Words that are never a person's name. */
export const NOT_NAMES = new Set([
  'i', 'me', 'my', 'mujhe', 'maine', 'mene', 'mera', 'meri', 'hum', 'we', 'it', 'him', 'her', 'them', 'the', 'a', 'an', 'for', 'on', 'in', 'at',
  'rs', 'inr', 'rupees', 'today', 'yesterday', 'aaj', 'kal', 'bank', 'cash', 'upi', 'card', 'loan', 'friend', 'and', 'aur',
  'मैंने', 'मुझे', 'मुझको', 'हमने', 'મેં', 'મને', 'અમે',
])

export const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6, jul: 7, july: 7,
  aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
}

export const MULTIPLIERS: Record<string, number> = {
  k: 1_000, thousand: 1_000, hazar: 1_000, hazaar: 1_000, 'हज़ार': 1_000, 'हजार': 1_000, 'હજાર': 1_000,
  lakh: 100_000, lac: 100_000, lakhs: 100_000, 'लाख': 100_000, 'લાખ': 100_000,
  crore: 10_000_000, cr: 10_000_000, 'करोड़': 10_000_000, 'કરોડ': 10_000_000,
}

export const CURRENCY_WORDS = ['₹', 'rs.', 'rs', 'inr', 'rupees', 'rupee', 'rupaye', 'rupiya', 'रुपये', 'रुपए', 'रु', 'રૂપિયા', 'રૂ']

/** Postpositions that follow a name: "Ramesh ko", "रमेश को", "રમેશ ને". */
export const TO_MARKERS = ['ko', 'को', 'ને']
/** Romanised Gujarati verbs: with these, "Ramesh ne" means "to Ramesh", not "Ramesh (did)". */
export const GU_ROMAN_VERBS = ['aapya', 'apya', 'pacha', 'udhar aapya', 'malya', 'lidha']
export const FROM_MARKERS = ['se', 'से', 'પાસેથી', 'થી', 'pase', 'pasethi', 'thi']
export const SUBJECT_MARKERS = ['ne', 'ने']
/** Gujarati writes postpositions joined to the name: "રમેશને", "મહેશપાસેથી". */
export const GU_SUFFIXES = ['પાસેથી', 'ને', 'થી', 'નો', 'ની', 'ના']
