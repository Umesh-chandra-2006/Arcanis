// Telugu and Hindi words for the word list (shared/profanity.ts), approved by
// the founder. All are matched as whole words. Ordinary words and names that
// must keep passing are in server/word-list.test.ts: add to those first.

/** Written in English letters. */
export const ENGLISH_LETTERS = [
  // Hindi
  "madarchod", "madarchodh", "madharchod", "maderchod", "behenchod", "bahenchod", "behnchod", "bhenchod", "bhainchod", "benchod", "banchod",
  "betichod", "beti chod", "chutiya", "chutiye", "chutiyapa", "chootiya", "chootiye", "chutmarike", "chootmarike", "chutmari", "bhosdike",
  "bhosadike", "bhosdi", "bhosadi", "bhosdiwale", "bosdike", "bosadike", "bhosda", "bhosada", "bhadwa", "bhadwe", "bhadve", "gaandu", "gaand",
  "lawda", "lawde", "lavda", "lavde", "lowda", "jhaant", "jhaat", "jhaatu", "chudakkad", "chudakkar", "bakchod", "bakchodi", "randibaaz", "randibaz",
  "randi ki aulad", "randi ki aulaad", "randi ka bachcha", "randi ka baccha", "maa ki chut", "maa ki choot", "maa ka bhosda", "maa ka bhosada",
  "suar ki aulad", "suar ki aulaad", "kutte ki aulad", "kutte ki aulaad", "raand", "chhinal", "chhinaal", "chinaal", "haramzada", "haramzaada",
  "haramzadi", "haramzaadi", "haramzade", "haramzaade", "haramjada", "haramjadi", "haramkhor", "haraamkhor", "harami", "haraami", "hijda", "hijde",
  "laundebaaz", "laundebaz", "londebaaz", "kathmulla", "katmulla",
  // Telugu
  "lanja", "lanjaa", "lanjalu", "lanjakoduku", "lanja koduku", "lanjakodaka", "lanja kodaka", "lanjodaka", "lanjamunda", "lanja munda", "lanjadana",
  "lanjadaana", "lanjadi", "mundakoduku", "munda koduku", "mundakodaka", "munda kodaka", "mundamopi", "munda mopi", "dengey", "dengeyi", "dengei",
  "dengutha", "denguta", "denguthanu", "denginchuko", "dengichuko", "ammanu dengu", "ammani dengu", "guddalo dengu", "dengulata", "dengulaata",
  "modda", "moddagudu", "modda gudu", "moddakudu", "modda kudu", "pooku", "pookulo", "pukulo", "erripuka", "erri puka", "erripooka", "erri pooka",
  "yerripuka", "yerri puka", "yerripooka", "yerri pooka", "verripuka", "verri puka", "pichipuka", "pichi puka", "picchipuka", "pichipooka",
  "pichi pooka", "kojja", "donganakoduku", "donga na koduku", "donganakodaka", "donga na kodaka", "lambdikoduku", "lambdi koduku", "lambdikodaka",
  "lambdi kodaka", "lambdi", "bosidike", "bosudike", "lavada", "dengu",
];

/** Short forms, matched only when typed as one word. */
export const SHORT_FORMS = ["bsdk", "bkl", "mkc", "tmkc"];

/** Written in their own script. */
export const NATIVE_SCRIPT = [
  // Hindi
  "मादरचोद", "बहनचोद", "भेनचोद", "बेटीचोद", "चूतिया", "चुतिया", "चूतमारिके", "भोसड़ीके", "भोसड़ी", "भोसड़ा", "भड़वा", "भड़वे", "गांडू", "गांड",
  "लौड़ा", "लौड़े", "झांट", "झाटू", "चुदाई", "चुदक्कड़", "बकचोद", "बकचोदी", "रंडीबाज़", "रंडी की औलाद", "रंडी का बच्चा", "माँ की चूत",
  "माँ का भोसड़ा", "सुअर की औलाद", "कुत्ते की औलाद", "रांड", "छिनाल", "हरामज़ादा", "हरामज़ादी", "हरामखोर", "हरामी", "हिजड़ा", "हिजड़े", "लौंडेबाज़",
  "कठमुल्ला", "कटुआ", "चूत", "चोदू", "चोदना", "रंडी", "लंड", "लोडू",
  // Telugu
  "లంజ", "లంజా", "లంజలు", "లంజకొడుకు", "లంజకొడకా", "లంజముండ", "లంజదానా", "లంజది", "ముండకొడుకు", "ముండకొడకా", "ముండమోపి", "దెంగెయ్", "దెంగేయ్",
  "దెంగుతా", "దెంగుతాను", "దెంగించుకో", "అమ్మను దెంగు", "అమ్మని దెంగు", "గుద్దలో దెంగు", "దెంగులాట", "మొడ్డ", "మొడ్డగుడు", "మొడ్డ కుడు", "పూకు",
  "పూకులో", "ఎర్రిపూక", "వెర్రిపూక", "పిచ్చిపూక", "కొజ్జా", "దొంగనాకొడుకు", "దొంగనాకొడకా", "లంబ్డీకొడుకు", "లంబ్డీకొడకా", "లంబ్డీ", "బోసిడీకే",
  "లవడా", "దెంగు", "గుద్ద",
];
