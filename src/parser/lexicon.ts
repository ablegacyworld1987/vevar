/**
 * Keyword dictionaries for English, Hinglish (romanised Hindi/Gujarati), Hindi (Devanagari) and Gujarati.
 * Phrases are matched against lowercased, space-joined tokens.
 */

export const CATEGORY_WORDS: Record<string, string[]> = {
  fuel: ['petrol', 'diesel', 'fuel', 'cng', 'patrol', 'petrool', 'pertol', 'petral', 'diesal', 'disel', 'dijal', 'dizal', 'deasel', 'पेट्रोल', 'डीजल', 'પેટ્રોલ', 'ડીઝલ'],
  food: [
    'food', 'lunch', 'dinner', 'breakfast', 'restaurant', 'hotel', 'cafe', 'coffee', 'tea', 'chai', 'snacks', 'swiggy', 'zomato',
    'pizza', 'burger', 'biryani', 'party', 'drinks', 'beer',
    'nashta', 'khana', 'khane', 'jamvanu', 'खाना', 'खाने', 'नाश्ता', 'चाय', 'जमण', 'નાસ્તો', 'જમવાનું', 'ચા', 'જમણ',
  ],
  groceries: [
    'grocery', 'groceries', 'vegetables', 'veggies', 'sabji', 'sabzi', 'shaak', 'milk', 'doodh', 'dudh', 'kirana', 'ration', 'fruits',
    'सब्जी', 'सब्ज़ी', 'दूध', 'किराना', 'राशन', 'फल', 'શાક', 'શાકભાજી', 'દૂધ', 'કરિયાણું', 'ફળ',
  ],
  rent: ['rent', 'house rent', 'kiraya', 'bhadu', 'किराया', 'ભાડું'],
  transport: ['auto', 'rickshaw', 'taxi', 'cab', 'uber', 'ola', 'rapido', 'bus', 'train', 'metro', 'ticket', 'parking', 'toll', 'ऑटो', 'बस', 'रिक्शा', 'ઓટો', 'રીક્ષા', 'બસ'],
  bills: [
    'electricity', 'bijli', 'light bill', 'bill', 'recharge', 'mobile', 'wifi', 'internet', 'broadband', 'gas', 'cylinder', 'water bill', 'dth', 'insurance', 'premium', 'emi', 'subscription',
    'बिजली', 'रिचार्ज', 'बिल', 'गैस', 'લાઇટ', 'વીજળી', 'રિચાર્જ', 'બિલ', 'ગેસ',
  ],
  shopping: ['shopping', 'clothes', 'kapde', 'shoes', 'amazon', 'flipkart', 'meesho', 'कपड़े', 'जूते', 'કપડાં', 'બુટ'],
  health: ['medicine', 'medicines', 'doctor', 'hospital', 'dawai', 'dawa', 'pharmacy', 'chemist', 'gym', 'दवाई', 'दवा', 'डॉक्टर', 'દવા', 'ડોક્ટર', 'દવાખાનું'],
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
  /** Money going to a person: with a name and no category this is a loan, or paying back what you owe. */
  give: [
    'gave', 'give', 'given', 'paid', 'sent', 'transferred', 'diya', 'diye', 'di', 'dia', 'de diya', 'de diye', 'de di', 'bheja', 'bheje',
    'दिया', 'दिए', 'दी', 'दे दिए', 'दे दिया', 'भेजा', 'भेजे',
    'આપ્યા', 'આપી', 'આપ્યો', 'આપ્યું', 'આપેલા', 'મોકલ્યા', 'aapya', 'apya', 'aapi', 'api', 'aapyo', 'apyo', 'aapyu', 'apyu', 'aapela', 'mokalya',
  ],
  /** Money coming from a person: borrowing, or them paying you back. */
  take: [
    'took', 'taken', 'take', 'liya', 'liye', 'li', 'le liye', 'le liya', 'लिया', 'लिए', 'ली', 'ले लिए', 'ले लिया',
    'લીધા', 'લીધી', 'લીધો', 'લીધું', 'lidha', 'lidhi', 'lidho', 'lidhu', 'lidhaa',
  ],
  transfer: ['transfer', 'transferred', 'moved', 'move'],
  withdraw: ['withdrew', 'withdraw', 'withdrawn', 'atm', 'nikale', 'nikala', 'निकाले', 'निकाला', 'ઉપાડ્યા'],
  deposit: ['deposited', 'deposit', 'jama kiya', 'jama kiye', 'जमा किए', 'जमा किया', 'જમા કર્યા'],
  /** Savings goals. */
  goal: ['goal', 'goals', 'savings goal', 'saving goal', 'save', 'saving', 'bachana', 'bachat', 'बचाना', 'बचत', 'लक्ष्य', 'lakshya', 'બચત', 'બચાવવા', 'ધ્યેય', 'lakshy'],
  goalIn: [
    'saved', 'save', 'add', 'added', 'put', 'deposit', 'deposited', 'set aside', 'moved', 'move', 'transfer', 'transferred',
    'jama', 'daala', 'daale', 'dala', 'dale', 'bachaye', 'bachaya', 'जमा', 'डाले', 'डाला', 'बचाए', 'बचाया', 'જમા', 'નાખ્યા', 'બચાવ્યા', 'muke', 'mukya', 'મૂક્યા',
  ],
  goalOut: [
    'took', 'take', 'taken', 'took out', 'withdraw', 'withdrew', 'withdrawn', 'used', 'nikala', 'nikale', 'nikaale', 'nikal',
    'निकाले', 'निकाला', 'ઉપાડ્યા', 'upadya', 'kadhya', 'કાઢ્યા',
  ],
  /** Due dates: "Ramesh due 15 Dec", "Ramesh 15 tarikh tak dega", "what's due?" */
  due: [
    'due', 'due date', 'return by', 'pay by', 'give by', 'pay back by', 'till', 'until', 'deadline', 'upcoming', 'coming up',
    'will pay', 'will return', 'will give', 'tak', 'dega', 'degi', 'denge', 'lautayega', 'lautayegi',
    'तक', 'देगा', 'देगी', 'देंगे', 'लौटाएगा', 'लौटाएगी', 'સુધી', 'sudhi', 'આપશે', 'aapse', 'apse', 'પાછા આપશે',
  ],
  tomorrow: ['tomorrow', 'kal', 'कल', 'આવતીકાલે', 'કાલે', 'kale', 'aavtikale'],
  remind: ['remind', 'reminder', 'whatsapp', 'yaad dilao', 'yaad dila do', 'yaad karao', 'याद दिलाओ', 'याद दिला दो', 'याद दिलाना', 'યાદ કરાવો', 'યાદ અપાવો', 'yaad karavo'],
  budget: ['budget', 'budgets', 'bajet', 'बजट', 'બજેટ'],
  /** Bills shared with friends: "dinner 2400 split with Ramesh and Suresh". */
  split: [
    'split', 'splitted', 'splitting', 'split it', 'divide', 'divided', 'shared', 'go dutch', 'half half', 'half-half',
    'baant', 'baanta', 'baanti', 'baante', 'bant', 'banta', 'bante', 'baat', 'baata', 'adha adha', 'aadha aadha', 'adha-adha', 'aadha-aadha',
    'बाँटा', 'बांटा', 'बाँटे', 'बांटे', 'बाँटी', 'बांटी', 'बाँट', 'बांट', 'आधा आधा', 'आधा-आधा',
    'વહેંચ્યું', 'વહેંચ્યા', 'વહેંચી', 'વહેંચ', 'વહેંચ્યો', 'vehchya', 'vahechya', 'vehchyu', 'અડધું અડધું', 'અડધા અડધા', 'adadhu adadhu',
  ],
  /** Words before the friends' names: "split with Ramesh". */
  splitWith: ['with', 'between', 'among', 'amongst', 'b/w', 'w/'],
  /** Words after them: "Ramesh aur Suresh ke saath". */
  splitSaath: ['saath', 'sath', 'saathe', 'sathe', 'साथ', 'સાથે'],
  remove: ['remove', 'delete', 'clear', 'no', 'hatao', 'hata do', 'हटाओ', 'हटा दो', 'કાઢો', 'કાઢી નાખો'],
  undo: ['undo', 'cancel', 'delete', 'delete last', 'delete it', 'remove', 'remove last', 'hatao', 'galat', 'हटाओ', 'रद्द', 'ગલત', 'કાઢી નાખો', 'રદ'],
  change: ['change it to', 'make it', 'change to', 'actually', 'correct it to', 'nahi', 'not', 'नहीं', 'નહીં'],
  today: ['today', 'aaj', 'आज', 'આજે', 'આજ'],
  yesterday: ['yesterday', 'kal', 'कल', 'ગઈકાલે', 'કાલે'],
  dayBefore: ['day before yesterday', 'parso', 'परसों', 'પરમ દિવસે'],
  question: ['how much', 'how many', 'kitna', 'kitne', 'kitni', 'कितना', 'कितने', 'कितनी', 'કેટલા', 'કેટલું', 'who owes', 'kaun', 'कौन', 'કોણ', 'what is my', 'show', 'balance', 'total'],
}

/** Joining friends' names: "Ramesh and Suresh". */
export const SPLIT_JOIN = ['and', '&', 'aur', 'और', 'ane', 'અને', 'plus', 'n', 'equally', 'equal', 'evenly', 'barabar', 'बराबर', 'બરાબર', 'ke', 'के', 'ki', 'की', 'ni', 'ની', 'na', 'ના', 'the']
/** You, among the people sharing: "split with me", "Ramesh and I". */
export const SPLIT_ME = ['me', 'i', 'myself', 'mujhe', 'main', 'mai', 'mere', 'meri', 'maine', 'mene', 'us', 'we', 'hum', 'मैं', 'मुझे', 'मेरे', 'मैंने', 'हम', 'हमने', 'હું', 'મને', 'મારી', 'મેં', 'અમે', 'mane']
/** "split with friends": there are friends, but no names. */
export const SPLIT_GENERIC = [
  'friends', 'friend', 'everyone', 'everybody', 'all', 'others', 'people', 'roommates', 'roommate', 'colleagues', 'gang', 'group', 'team',
  'dost', 'dosto', 'doston', 'sab', 'sabke', 'sabhi', 'log', 'logo', 'logon', 'mitra', 'mitro', 'jan', 'jano', 'jana',
  'दोस्त', 'दोस्तों', 'सब', 'सबके', 'लोग', 'लोगों', 'मित्र', 'મિત્રો', 'મિત્ર', 'બધા', 'લોકો', 'જણ', 'જણા',
]
/** "split 4 ways", "between 4 people". */
export const SPLIT_WAYS = ['ways', 'way', 'people', 'persons', 'friends', 'log', 'logo', 'logon', 'jan', 'jano', 'jana', 'लोग', 'लोगों', 'લોકો', 'જણ', 'જણા']
/** Said after the one who paid: "Ramesh paid", "Ramesh ne". */
export const SPLIT_PAID = ['paid', 'payed', 'ne', 'ने', 'bhara', 'bhare', 'bharya', 'chukavya', 'ભર્યા', 'ચૂકવ્યા']

export const ACCOUNT_WORDS: Record<'cash' | 'upi' | 'card' | 'bank', string[]> = {
  cash: ['cash', 'nakad', 'nakadi', 'rokda', 'नकद', 'कैश', 'रोकड़', 'રોકડ', 'રોકડા', 'કેશ'],
  upi: ['upi', 'gpay', 'google pay', 'phonepe', 'phone pe', 'paytm', 'bhim'],
  card: ['card', 'credit card', 'कार्ड', 'કાર્ડ'],
  bank: ['bank', 'account', 'sbi', 'hdfc', 'icici', 'axis', 'kotak', 'pnb', 'bob', 'बैंक', 'બેંક'],
}

/** Words that are never a person's name. */
export const NOT_NAMES = new Set([
  'i', 'me', 'my', 'mujhe', 'maine', 'mene', 'mera', 'meri', 'hum', 'we', 'it', 'him', 'her', 'them', 'the', 'a', 'an', 'for', 'on', 'in', 'at',
  'rs', 'inr', 'rupees', 'today', 'yesterday', 'aaj', 'kal', 'aaje', 'kale', 'parso', 'mara', 'maro', 'mari', 'mare', 'hu', 'mai', 'main', 'tame', 'ma', 'mate', 'ke', 'ki', 'ka', 'na', 'no', 'ni', 'nu', 'che', 'chhe', 'hai', 'he', 'tha', 'thi', 'hata', 'hato', 'total', 'bank', 'cash', 'upi', 'card', 'loan', 'friend', 'and', 'aur',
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
export const GU_ROMAN_VERBS = ['aapya', 'apya', 'aapi', 'api', 'aapyo', 'apyo', 'aapyu', 'apyu', 'aapela', 'mokalya', 'pacha', 'udhar aapya', 'malya', 'lidha', 'lidhi', 'lidho']
export const FROM_MARKERS = ['se', 'से', 'પાસેથી', 'થી', 'pase', 'pasethi', 'thi']
export const SUBJECT_MARKERS = ['ne', 'ने', 'e', 'એ']
/** Words after a first name that belong to it: "Jignesh bhai", "Neha ben". */
export const HONORIFICS = ['bhai', 'ben', 'bhabhi', 'kaka', 'kaki', 'mama', 'mami', 'masi', 'ji', 'sir', 'madam', 'uncle', 'aunty', 'sheth', 'saheb', 'sahab', 'भाई', 'जी', 'ભાઈ', 'બેન']
/** Gujarati writes postpositions joined to the name: "રમેશને", "મહેશપાસેથી". */
export const GU_SUFFIXES = ['પાસેથી', 'ને', 'થી', 'નો', 'ની', 'ના']

/** Phrases that make an entry repeat. */
export const RECURRING: Record<'daily' | 'weekly' | 'monthly' | 'yearly', string[]> = {
  monthly: [
    'every month', 'each month', 'monthly', 'per month', 'har mahine', 'har mahina', 'har month', 'harek mahine', 'dar mahine',
    'हर महीने', 'हर महीना', 'हर माह', 'प्रति माह', 'मासिक', 'દર મહિને', 'દરેક મહિને', 'માસિક',
  ],
  weekly: [
    'every week', 'each week', 'weekly', 'per week', 'har hafte', 'har hafta', 'har week', 'dar athvadiye',
    'हर हफ्ते', 'हर हफ़्ते', 'हर सप्ताह', 'साप्ताहिक', 'દર અઠવાડિયે', 'સાપ્તાહિક',
  ],
  daily: [
    'every day', 'each day', 'daily', 'everyday', 'per day', 'har roz', 'har din', 'rozana', 'roz', 'roj', 'dar roj',
    'हर दिन', 'रोज़ाना', 'रोजाना', 'रोज़', 'रोज', 'દરરોજ', 'દર રોજ', 'રોજ',
  ],
  yearly: [
    'every year', 'each year', 'yearly', 'annually', 'annual', 'per year', 'har saal', 'har sal', 'dar varshe',
    'हर साल', 'सालाना', 'वार्षिक', 'દર વર્ષે', 'વાર્ષિક',
  ],
}

/** "every", for "every Monday". */
export const EVERY = ['every', 'each', 'har', 'हर', 'દર', 'dar']

/** Weekday names, 0 = Sunday. */
export const WEEKDAYS: Record<string, number> = {
  sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6,
  ravivar: 0, somvar: 1, mangalvar: 2, budhvar: 3, guruvar: 4, shukravar: 5, shanivar: 6,
  'रविवार': 0, 'सोमवार': 1, 'मंगलवार': 2, 'बुधवार': 3, 'गुरुवार': 4, 'शुक्रवार': 5, 'शनिवार': 6,
  'રવિવાર': 0, 'સોમવાર': 1, 'મંગળવાર': 2, 'બુધવાર': 3, 'ગુરુવાર': 4, 'શુક્રવાર': 5, 'શનિવાર': 6,
  'રવિવારે': 0, 'સોમવારે': 1, 'મંગળવારે': 2, 'બુધવારે': 3, 'ગુરુવારે': 4, 'શુક્રવારે': 5, 'શનિવારે': 6,
}

/** Words around a day of the month: "on 5th", "5 tarikh", "5 तारीख को", "તારીખ 5". */
export const DAY_BEFORE = ['on', 'tarikh', 'tareekh', 'तारीख', 'तारीख़', 'તારીખ', 'date']
export const DAY_AFTER = ['st', 'nd', 'rd', 'th', 'tarikh', 'tareekh', 'tarik', 'तारीख', 'तारीख़', 'તારીખ', 'તારીખે', 'tarikhe', 'date']
export const DAY_TRAILERS = ['ko', 'को', 'e', 'એ', 'ne']
