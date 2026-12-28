// Synthetic prompts. Each contains just one whole-rupee amount.
const prompts = [
  ['te-01', 'te-IN', 'Telugu + English', 'Mee bill ₹1,500. Friday lopu pay cheyandi.', 1500],
  ['te-02', 'te-IN', 'Telugu + English', 'మీ బిల్లు ₹1,500. Friday లోపు pay చేయండి.', 1500],
  ['te-03', 'te-IN', 'Telugu + English', 'మీ బిల్లు ₹15,000. Friday లోపు pay చేయండి.', 15000],
  ['te-04', 'te-IN', 'Telugu + English', 'మీ బిల్లు ₹1,050. Friday లోపు pay చేయండి.', 1050],
  ['hi-01', 'hi-IN', 'Hindi + English', 'आपका बिल ₹1,500 है। Friday तक pay कर दीजिए।', 1500],
  ['hi-02', 'hi-IN', 'Hindi + English', 'आपका बिल ₹15,000 है। Friday तक pay कर दीजिए।', 15000],
  ['hi-03', 'hi-IN', 'Hindi + English', 'आपका बिल ₹1,050 है। Friday तक pay कर दीजिए।', 1050],
  ['ta-01', 'ta-IN', 'Tamil + English', 'உங்கள் பில் ₹1,500. Fridayக்குள் செலுத்தவும்.', 1500],
  ['kn-01', 'kn-IN', 'Kannada + English', 'ನಿಮ್ಮ ಬಿಲ್ ₹1,500. Friday ಒಳಗೆ ಪಾವತಿಸಿ.', 1500],
  ['ml-01', 'ml-IN', 'Malayalam + English', 'നിങ്ങളുടെ ബിൽ ₹1,500. Fridayയ്ക്കകം അടയ്ക്കുക.', 1500],
  ['en-01', 'en-IN', 'English', 'Your bill is ₹1,500. Please pay by Friday.', 1500],
  ['en-02', 'en-IN', 'English', 'Your bill is ₹15,000. Please pay by Friday.', 15000],
  ['en-03', 'en-IN', 'English', 'Your bill is ₹1,050. Please pay by Friday.', 1050]
];
export const cases = prompts.map(([id, language, label, text, expected]) =>
  ({id, language, label, text, expected, datasetVersion:"1.1", validation:"Requires native-speaker validation"}));
