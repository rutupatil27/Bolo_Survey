// Languages and the resident-facing screen text in each of them.
// Admin pages (builder, verification, reports) are in English.

import { CONFIRM_EXTRA, DETAILS_EXTRA, LANGS_EXTRA, UI_EXTRA } from "./i18n-extra";

export const LANGS = {
  en: { name: "English", native: "English", locale: "en-IN" },
  hi: { name: "Hindi", native: "हिंदी", locale: "hi-IN" },
  mr: { name: "Marathi", native: "मराठी", locale: "mr-IN" },
  gu: { name: "Gujarati", native: "ગુજરાતી", locale: "gu-IN" },
  bn: { name: "Bengali", native: "বাংলা", locale: "bn-IN" },
  kn: { name: "Kannada", native: "ಕನ್ನಡ", locale: "kn-IN" },
  te: { name: "Telugu", native: "తెలుగు", locale: "te-IN" },
  ...LANGS_EXTRA,
};
export const LANG_CODES = Object.keys(LANGS);

// Text in the wanted language, else English, else any language we have.
export function pick(obj, lang) {
  if (!obj) return "";
  return obj[lang] || obj.en || Object.values(obj).find(Boolean) || "";
}
// Which language `pick` actually returned (so we speak it with the right voice).
export function pickLang(obj, lang) {
  if (!obj) return lang;
  if (obj[lang]) return lang;
  if (obj.en) return "en";
  return Object.keys(obj).find((k) => obj[k]) || lang;
}

const UI = {
  en: {
    ready: "I will ask {n} questions, one by one. After each question the microphone turns on by itself.",
    consent: "This survey is voluntary. You can skip any question, change an answer, or stop at any time.",
    start: "Start", speaking: "🔊 Reading the question…", listening: "🎙️ Speak now… I'm listening", thinking: "🤔 Understanding your answer…",
    idle: "Tap the mic and say your answer", saving: "Saving…", repeat: "🔁 Repeat", skip: "Skip ⏭", typeHere: "Or type here…", send: "Send",
    noSpeech: "I didn't hear anything. Tap the mic and try again.", micBlocked: "Microphone is blocked. Allow the mic in your browser, or type the answer.",
    micError: "There was a problem with the mic. Try again or type the answer.", serverError: "Couldn't reach the server. Please try again.",
    reviewTitle: "Your answers", reviewIntro: "Let me read your answers back.", reviewAsk: "Is everything correct? Say yes or no.",
    whichToChange: "Okay. Tap Change next to the answer you want to fix.", sayYesNo: "🎙️ Say yes or no", change: "Change",
    confirm: "✅ Yes, all correct. Save", clarified: "clarified", corrected: "corrected", youSaid: "You said",
    doneTitle: "Thank you! 🙏", doneBody: "Your answers have been saved.", thanks: "Thank you. Your answers have been saved.",
    newSurvey: "New survey", noVoice: "This device has no {lang} voice, so questions are shown on screen only.", yes: "Yes", no: "No",
  },
  hi: {
    ready: "मैं {n} सवाल एक-एक करके पूछूँगा। हर सवाल के बाद माइक अपने आप चालू हो जाएगा।",
    consent: "यह सर्वे आपकी मर्ज़ी से है। आप कोई भी सवाल छोड़ सकते हैं, जवाब बदल सकते हैं या कभी भी रुक सकते हैं।",
    start: "शुरू करें", speaking: "🔊 सवाल सुनाया जा रहा है…", listening: "🎙️ बोलिए… मैं सुन रहा हूँ", thinking: "🤔 समझ रहा हूँ…",
    idle: "माइक दबाइए और जवाब बोलिए", saving: "सेव हो रहा है…", repeat: "🔁 फिर से सुनें", skip: "छोड़ें ⏭", typeHere: "या यहाँ टाइप करें…", send: "भेजें",
    noSpeech: "कुछ सुनाई नहीं दिया। माइक दबाकर फिर से बोलिए।", micBlocked: "माइक की अनुमति बंद है। ब्राउज़र में माइक चालू करें या जवाब टाइप करें।",
    micError: "माइक में दिक्कत आई। फिर से कोशिश करें या टाइप करें।", serverError: "सर्वर से जवाब नहीं मिला। फिर से कोशिश करें।",
    reviewTitle: "आपके जवाब", reviewIntro: "अब मैं आपके जवाब दोहराता हूँ।", reviewAsk: "क्या यह सब सही है? हाँ या नहीं बोलिए।",
    whichToChange: "ठीक है। जो जवाब बदलना है, उसके आगे 'बदलें' दबाइए।", sayYesNo: "🎙️ हाँ या नहीं बोलिए", change: "बदलें",
    confirm: "✅ हाँ, सब सही है। सेव करें", clarified: "दोबारा पूछकर साफ़", corrected: "बदला गया", youSaid: "आपने कहा",
    doneTitle: "धन्यवाद! 🙏", doneBody: "आपके जवाब सेव हो गए।", thanks: "धन्यवाद। आपके जवाब सेव हो गए।",
    newSurvey: "नया सर्वे", noVoice: "इस डिवाइस में {lang} आवाज़ नहीं है, इसलिए सवाल सिर्फ़ स्क्रीन पर दिखेंगे।", yes: "हाँ", no: "नहीं",
  },
  mr: {
    ready: "मी {n} प्रश्न एकेक करून विचारीन. प्रत्येक प्रश्नानंतर माइक आपोआप सुरू होईल.",
    consent: "हे सर्वेक्षण ऐच्छिक आहे. तुम्ही कोणताही प्रश्न सोडू शकता, उत्तर बदलू शकता किंवा कधीही थांबू शकता.",
    start: "सुरू करा", speaking: "🔊 प्रश्न वाचला जात आहे…", listening: "🎙️ बोला… मी ऐकत आहे", thinking: "🤔 समजून घेत आहे…",
    idle: "माइक दाबा आणि उत्तर सांगा", saving: "सेव्ह होत आहे…", repeat: "🔁 पुन्हा ऐका", skip: "सोडा ⏭", typeHere: "किंवा इथे टाइप करा…", send: "पाठवा",
    noSpeech: "काही ऐकू आलं नाही. माइक दाबून पुन्हा बोला.", micBlocked: "माइकची परवानगी बंद आहे. ब्राउझरमध्ये माइक सुरू करा किंवा उत्तर टाइप करा.",
    micError: "माइकमध्ये अडचण आली. पुन्हा प्रयत्न करा किंवा टाइप करा.", serverError: "सर्व्हरशी संपर्क झाला नाही. पुन्हा प्रयत्न करा.",
    reviewTitle: "तुमची उत्तरं", reviewIntro: "आता मी तुमची उत्तरं परत वाचतो.", reviewAsk: "हे सर्व बरोबर आहे का? हो किंवा नाही सांगा.",
    whichToChange: "ठीक आहे. जे उत्तर बदलायचं आहे त्यापुढे 'बदला' दाबा.", sayYesNo: "🎙️ हो किंवा नाही सांगा", change: "बदला",
    confirm: "✅ हो, सर्व बरोबर आहे. सेव्ह करा", clarified: "पुन्हा विचारून स्पष्ट", corrected: "बदललं", youSaid: "तुम्ही म्हणालात",
    doneTitle: "धन्यवाद! 🙏", doneBody: "तुमची उत्तरं सेव्ह झाली.", thanks: "धन्यवाद. तुमची उत्तरं सेव्ह झाली.",
    newSurvey: "नवीन सर्वेक्षण", noVoice: "या डिव्हाइसमध्ये {lang} आवाज नाही, त्यामुळे प्रश्न फक्त स्क्रीनवर दिसतील.", yes: "हो", no: "नाही",
  },
  gu: {
    ready: "હું {n} પ્રશ્નો એક પછી એક પૂછીશ. દરેક પ્રશ્ન પછી માઇક આપોઆપ ચાલુ થશે.",
    consent: "આ સર્વે સ્વૈચ્છિક છે. તમે કોઈ પણ પ્રશ્ન છોડી શકો છો, જવાબ બદલી શકો છો અથવા ગમે ત્યારે રોકી શકો છો.",
    start: "શરૂ કરો", speaking: "🔊 પ્રશ્ન સંભળાવાય છે…", listening: "🎙️ બોલો… હું સાંભળું છું", thinking: "🤔 સમજી રહ્યો છું…",
    idle: "માઇક દબાવો અને જવાબ બોલો", saving: "સેવ થઈ રહ્યું છે…", repeat: "🔁 ફરી સાંભળો", skip: "છોડો ⏭", typeHere: "અથવા અહીં ટાઇપ કરો…", send: "મોકલો",
    noSpeech: "કંઈ સંભળાયું નહીં. માઇક દબાવીને ફરી બોલો.", micBlocked: "માઇકની પરવાનગી બંધ છે. બ્રાઉઝરમાં માઇક ચાલુ કરો અથવા જવાબ ટાઇપ કરો.",
    micError: "માઇકમાં તકલીફ આવી. ફરી પ્રયત્ન કરો અથવા ટાઇપ કરો.", serverError: "સર્વર સાથે સંપર્ક ન થયો. ફરી પ્રયત્ન કરો.",
    reviewTitle: "તમારા જવાબો", reviewIntro: "હવે હું તમારા જવાબો ફરીથી સંભળાવું છું.", reviewAsk: "શું બધું સાચું છે? હા કે ના બોલો.",
    whichToChange: "બરાબર. જે જવાબ બદલવો હોય તેની સામે 'બદલો' દબાવો.", sayYesNo: "🎙️ હા કે ના બોલો", change: "બદલો",
    confirm: "✅ હા, બધું સાચું છે. સેવ કરો", clarified: "ફરી પૂછીને સ્પષ્ટ", corrected: "બદલાયું", youSaid: "તમે કહ્યું",
    doneTitle: "આભાર! 🙏", doneBody: "તમારા જવાબો સેવ થઈ ગયા.", thanks: "આભાર. તમારા જવાબો સેવ થઈ ગયા.",
    newSurvey: "નવો સર્વે", noVoice: "આ ડિવાઇસમાં {lang} અવાજ નથી, તેથી પ્રશ્નો ફક્ત સ્ક્રીન પર દેખાશે.", yes: "હા", no: "ના",
  },
  bn: {
    ready: "আমি {n}টি প্রশ্ন একে একে জিজ্ঞাসা করব। প্রতিটি প্রশ্নের পরে মাইক নিজে থেকেই চালু হবে।",
    consent: "এই সমীক্ষা স্বেচ্ছামূলক। আপনি যেকোনো প্রশ্ন বাদ দিতে, উত্তর বদলাতে বা যেকোনো সময় থামাতে পারেন।",
    start: "শুরু করুন", speaking: "🔊 প্রশ্ন পড়া হচ্ছে…", listening: "🎙️ বলুন… আমি শুনছি", thinking: "🤔 বুঝে নিচ্ছি…",
    idle: "মাইক টিপে উত্তর বলুন", saving: "সেভ হচ্ছে…", repeat: "🔁 আবার শুনুন", skip: "বাদ দিন ⏭", typeHere: "অথবা এখানে লিখুন…", send: "পাঠান",
    noSpeech: "কিছু শোনা যায়নি। মাইক টিপে আবার বলুন।", micBlocked: "মাইকের অনুমতি বন্ধ। ব্রাউজারে মাইক চালু করুন বা উত্তর লিখুন।",
    micError: "মাইকে সমস্যা হয়েছে। আবার চেষ্টা করুন বা লিখুন।", serverError: "সার্ভারের সাথে যোগাযোগ হয়নি। আবার চেষ্টা করুন।",
    reviewTitle: "আপনার উত্তর", reviewIntro: "এবার আমি আপনার উত্তরগুলো আবার পড়ে শোনাচ্ছি।", reviewAsk: "সব কি ঠিক আছে? হ্যাঁ বা না বলুন।",
    whichToChange: "ঠিক আছে। যে উত্তর বদলাতে চান তার পাশে 'বদলান' টিপুন।", sayYesNo: "🎙️ হ্যাঁ বা না বলুন", change: "বদলান",
    confirm: "✅ হ্যাঁ, সব ঠিক আছে। সেভ করুন", clarified: "আবার জিজ্ঞাসা করে স্পষ্ট", corrected: "বদলানো হয়েছে", youSaid: "আপনি বলেছেন",
    doneTitle: "ধন্যবাদ! 🙏", doneBody: "আপনার উত্তর সেভ হয়েছে।", thanks: "ধন্যবাদ। আপনার উত্তর সেভ হয়েছে।",
    newSurvey: "নতুন সমীক্ষা", noVoice: "এই ডিভাইসে {lang} কণ্ঠ নেই, তাই প্রশ্ন শুধু স্ক্রিনে দেখা যাবে।", yes: "হ্যাঁ", no: "না",
  },
  kn: {
    ready: "ನಾನು {n} ಪ್ರಶ್ನೆಗಳನ್ನು ಒಂದೊಂದಾಗಿ ಕೇಳುತ್ತೇನೆ. ಪ್ರತಿ ಪ್ರಶ್ನೆಯ ನಂತರ ಮೈಕ್ ತಾನಾಗಿಯೇ ಆನ್ ಆಗುತ್ತದೆ.",
    consent: "ಈ ಸಮೀಕ್ಷೆ ಸ್ವಯಂಪ್ರೇರಿತ. ನೀವು ಯಾವುದೇ ಪ್ರಶ್ನೆಯನ್ನು ಬಿಡಬಹುದು, ಉತ್ತರ ಬದಲಿಸಬಹುದು ಅಥವಾ ಯಾವಾಗ ಬೇಕಾದರೂ ನಿಲ್ಲಿಸಬಹುದು.",
    start: "ಪ್ರಾರಂಭಿಸಿ", speaking: "🔊 ಪ್ರಶ್ನೆ ಓದಲಾಗುತ್ತಿದೆ…", listening: "🎙️ ಹೇಳಿ… ನಾನು ಕೇಳುತ್ತಿದ್ದೇನೆ", thinking: "🤔 ಅರ್ಥಮಾಡಿಕೊಳ್ಳುತ್ತಿದ್ದೇನೆ…",
    idle: "ಮೈಕ್ ಒತ್ತಿ ಉತ್ತರ ಹೇಳಿ", saving: "ಉಳಿಸಲಾಗುತ್ತಿದೆ…", repeat: "🔁 ಮತ್ತೆ ಕೇಳಿ", skip: "ಬಿಡಿ ⏭", typeHere: "ಅಥವಾ ಇಲ್ಲಿ ಟೈಪ್ ಮಾಡಿ…", send: "ಕಳುಹಿಸಿ",
    noSpeech: "ಏನೂ ಕೇಳಿಸಲಿಲ್ಲ. ಮೈಕ್ ಒತ್ತಿ ಮತ್ತೆ ಹೇಳಿ.", micBlocked: "ಮೈಕ್ ಅನುಮತಿ ನಿರ್ಬಂಧಿಸಲಾಗಿದೆ. ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಮೈಕ್ ಅನುಮತಿಸಿ ಅಥವಾ ಉತ್ತರ ಟೈಪ್ ಮಾಡಿ.",
    micError: "ಮೈಕ್‌ನಲ್ಲಿ ತೊಂದರೆ ಆಯಿತು. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ ಅಥವಾ ಟೈಪ್ ಮಾಡಿ.", serverError: "ಸರ್ವರ್ ಸಂಪರ್ಕ ಸಿಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",
    reviewTitle: "ನಿಮ್ಮ ಉತ್ತರಗಳು", reviewIntro: "ಈಗ ನಿಮ್ಮ ಉತ್ತರಗಳನ್ನು ಮತ್ತೆ ಓದುತ್ತೇನೆ.", reviewAsk: "ಎಲ್ಲವೂ ಸರಿಯೇ? ಹೌದು ಅಥವಾ ಇಲ್ಲ ಎಂದು ಹೇಳಿ.",
    whichToChange: "ಸರಿ. ಬದಲಿಸಬೇಕಾದ ಉತ್ತರದ ಪಕ್ಕ 'ಬದಲಿಸಿ' ಒತ್ತಿ.", sayYesNo: "🎙️ ಹೌದು ಅಥವಾ ಇಲ್ಲ ಹೇಳಿ", change: "ಬದಲಿಸಿ",
    confirm: "✅ ಹೌದು, ಎಲ್ಲವೂ ಸರಿ. ಉಳಿಸಿ", clarified: "ಮತ್ತೆ ಕೇಳಿ ಸ್ಪಷ್ಟ", corrected: "ಬದಲಿಸಲಾಗಿದೆ", youSaid: "ನೀವು ಹೇಳಿದ್ದು",
    doneTitle: "ಧನ್ಯವಾದ! 🙏", doneBody: "ನಿಮ್ಮ ಉತ್ತರಗಳನ್ನು ಉಳಿಸಲಾಗಿದೆ.", thanks: "ಧನ್ಯವಾದ. ನಿಮ್ಮ ಉತ್ತರಗಳನ್ನು ಉಳಿಸಲಾಗಿದೆ.",
    newSurvey: "ಹೊಸ ಸಮೀಕ್ಷೆ", noVoice: "ಈ ಸಾಧನದಲ್ಲಿ {lang} ಧ್ವನಿ ಇಲ್ಲ, ಆದ್ದರಿಂದ ಪ್ರಶ್ನೆಗಳು ಪರದೆಯ ಮೇಲೆ ಮಾತ್ರ ಕಾಣುತ್ತವೆ.", yes: "ಹೌದು", no: "ಇಲ್ಲ",
  },
  te: {
    ready: "నేను {n} ప్రశ్నలు ఒక్కొక్కటిగా అడుగుతాను. ప్రతి ప్రశ్న తర్వాత మైక్ దానంతట అదే ఆన్ అవుతుంది.",
    consent: "ఈ సర్వే స్వచ్ఛందం. మీరు ఏ ప్రశ్ననైనా వదిలేయవచ్చు, జవాబు మార్చవచ్చు లేదా ఎప్పుడైనా ఆపవచ్చు.",
    start: "ప్రారంభించండి", speaking: "🔊 ప్రశ్న చదువుతున్నాను…", listening: "🎙️ చెప్పండి… నేను వింటున్నాను", thinking: "🤔 అర్థం చేసుకుంటున్నాను…",
    idle: "మైక్ నొక్కి జవాబు చెప్పండి", saving: "సేవ్ అవుతోంది…", repeat: "🔁 మళ్ళీ వినండి", skip: "వదిలేయండి ⏭", typeHere: "లేదా ఇక్కడ టైప్ చేయండి…", send: "పంపండి",
    noSpeech: "ఏమీ వినిపించలేదు. మైక్ నొక్కి మళ్ళీ చెప్పండి.", micBlocked: "మైక్ అనుమతి ఆపివేయబడింది. బ్రౌజర్‌లో మైక్ అనుమతించండి లేదా జవాబు టైప్ చేయండి.",
    micError: "మైక్‌లో సమస్య వచ్చింది. మళ్ళీ ప్రయత్నించండి లేదా టైప్ చేయండి.", serverError: "సర్వర్‌ను చేరుకోలేకపోయాం. మళ్ళీ ప్రయత్నించండి.",
    reviewTitle: "మీ జవాబులు", reviewIntro: "ఇప్పుడు మీ జవాబులు మళ్ళీ చదివి వినిపిస్తాను.", reviewAsk: "అన్నీ సరైనవేనా? అవును లేదా కాదు అని చెప్పండి.",
    whichToChange: "సరే. మార్చాల్సిన జవాబు పక్కన 'మార్చండి' నొక్కండి.", sayYesNo: "🎙️ అవును లేదా కాదు చెప్పండి", change: "మార్చండి",
    confirm: "✅ అవును, అన్నీ సరైనవే. సేవ్ చేయండి", clarified: "మళ్ళీ అడిగి స్పష్టం", corrected: "మార్చబడింది", youSaid: "మీరు చెప్పింది",
    doneTitle: "ధన్యవాదాలు! 🙏", doneBody: "మీ జవాబులు సేవ్ అయ్యాయి.", thanks: "ధన్యవాదాలు. మీ జవాబులు సేవ్ అయ్యాయి.",
    newSurvey: "కొత్త సర్వే", noVoice: "ఈ పరికరంలో {lang} గొంతు లేదు, కాబట్టి ప్రశ్నలు స్క్రీన్‌పై మాత్రమే కనిపిస్తాయి.", yes: "అవును", no: "కాదు",
  },
};

// Asked before the survey questions when a surveyor goes house to house.
// "Parag" alone is not a full name: asked again for the surname.
export const FULL_NAME = {
  en: "Please tell the full name: first name and surname.",
  hi: "कृपया पूरा नाम बताइए: नाम और उपनाम दोनों।",
  mr: "कृपया पूर्ण नाव सांगा: नाव आणि आडनाव दोन्ही.",
  gu: "કૃપા કરીને પૂરું નામ જણાવો: નામ અને અટક બંને.",
  bn: "অনুগ্রহ করে পুরো নাম বলুন: নাম ও পদবি দুটোই।",
  kn: "ದಯವಿಟ್ಟು ಪೂರ್ಣ ಹೆಸರು ಹೇಳಿ: ಹೆಸರು ಮತ್ತು ಉಪನಾಮ ಎರಡೂ.",
  te: "దయచేసి పూర్తి పేరు చెప్పండి: పేరు మరియు ఇంటి పేరు రెండూ.",
  or: "ଦୟାକରି ପୂରା ନାମ କୁହନ୍ତୁ: ନାମ ଓ ସାଙ୍ଗିଆ ଦୁଇଟି।",
  pa: "ਕਿਰਪਾ ਕਰਕੇ ਪੂਰਾ ਨਾਮ ਦੱਸੋ: ਨਾਮ ਅਤੇ ਗੋਤ ਦੋਵੇਂ।",
  ml: "ദയവായി മുഴുവൻ പേര് പറയൂ: പേരും കുടുംബപ്പേരും.",
  as: "অনুগ্ৰহ কৰি সম্পূৰ্ণ নাম কওক: নাম আৰু উপাধি দুয়োটা।",
  ur: "براہ کرم پورا نام بتائیں: نام اور خاندانی نام دونوں۔",
};

export const DETAILS = {
  title: { en: "Household details", hi: "परिवार की जानकारी", mr: "कुटुंबाची माहिती", gu: "પરિવારની માહિતી", bn: "পরিবারের তথ্য", kn: "ಕುಟುಂಬದ ವಿವರ", te: "కుటుంబ వివరాలు" },
  name: {
    en: "What is the name of the head of the household?",
    hi: "परिवार के मुखिया का नाम क्या है?",
    mr: "कुटुंबप्रमुखाचं नाव काय आहे?",
    gu: "પરિવારના વડાનું નામ શું છે?",
    bn: "পরিবারের প্রধানের নাম কী?",
    kn: "ಕುಟುಂಬದ ಮುಖ್ಯಸ್ಥರ ಹೆಸರೇನು?",
    te: "కుటుంబ పెద్ద పేరు ఏమిటి?",
  },
  address: {
    en: "What is the house number or address?",
    hi: "मकान नंबर या पता क्या है?",
    mr: "घर क्रमांक किंवा पत्ता काय आहे?",
    gu: "મકાન નંબર અથવા સરનામું શું છે?",
    bn: "বাড়ির নম্বর বা ঠিকানা কী?",
    kn: "ಮನೆ ಸಂಖ್ಯೆ ಅಥವಾ ವಿಳಾಸ ಏನು?",
    te: "ఇంటి నంబర్ లేదా చిరునామా ఏమిటి?",
  },
};
for (const k of Object.keys(DETAILS_EXTRA)) Object.assign(DETAILS[k], DETAILS_EXTRA[k]);
export { CONFIRM_EXTRA };

// Consent, signature and offline phrases (resident-facing).
const UI_FIELD = {
  en: {
    consentAsk: "Do you agree to answer? Say yes or no.",
    consentDeclined: "Okay, thank you. Nothing has been saved.",
    agree: "✅ Yes, I agree", disagree: "❌ No", signInstead: "✍️ Sign instead",
    signHere: "Sign or put your thumb mark in the box", saveSignature: "Save signature", clear: "Clear",
    offlineVoice: "No internet for voice. Tap or type the answer.",
    savedOffline: "Saved on this phone. It will upload when the network is back.",
  },
  hi: {
    consentAsk: "क्या आप जवाब देने के लिए सहमत हैं? हाँ या नहीं बोलिए।",
    consentDeclined: "ठीक है, धन्यवाद। कुछ भी सेव नहीं किया गया।",
    agree: "✅ हाँ, मैं सहमत हूँ", disagree: "❌ नहीं", signInstead: "✍️ हस्ताक्षर करें",
    signHere: "बॉक्स में हस्ताक्षर करें या अंगूठा लगाएँ", saveSignature: "हस्ताक्षर सेव करें", clear: "मिटाएँ",
    offlineVoice: "आवाज़ के लिए इंटरनेट नहीं है। जवाब टैप या टाइप करें।",
    savedOffline: "इस फ़ोन में सेव हो गया। नेटवर्क आने पर अपलोड हो जाएगा।",
  },
  mr: {
    consentAsk: "तुम्ही उत्तर द्यायला तयार आहात का? हो किंवा नाही सांगा.",
    consentDeclined: "ठीक आहे, धन्यवाद. काहीही सेव्ह केलं नाही.",
    agree: "✅ हो, मी तयार आहे", disagree: "❌ नाही", signInstead: "✍️ सही करा",
    signHere: "चौकटीत सही करा किंवा अंगठा लावा", saveSignature: "सही सेव्ह करा", clear: "पुसा",
    offlineVoice: "आवाजासाठी इंटरनेट नाही. उत्तर टॅप किंवा टाइप करा.",
    savedOffline: "या फोनमध्ये सेव्ह झालं. नेटवर्क आल्यावर अपलोड होईल.",
  },
  gu: {
    consentAsk: "શું તમે જવાબ આપવા સંમત છો? હા કે ના બોલો.",
    consentDeclined: "બરાબર, આભાર. કંઈ પણ સેવ કર્યું નથી.",
    agree: "✅ હા, હું સંમત છું", disagree: "❌ ના", signInstead: "✍️ સહી કરો",
    signHere: "બોક્સમાં સહી કરો અથવા અંગૂઠો લગાવો", saveSignature: "સહી સેવ કરો", clear: "ભૂંસો",
    offlineVoice: "અવાજ માટે ઇન્ટરનેટ નથી. જવાબ ટેપ કે ટાઇપ કરો.",
    savedOffline: "આ ફોનમાં સેવ થયું. નેટવર્ક આવતાં અપલોડ થશે.",
  },
  bn: {
    consentAsk: "আপনি কি উত্তর দিতে রাজি? হ্যাঁ বা না বলুন।",
    consentDeclined: "ঠিক আছে, ধন্যবাদ। কিছুই সেভ করা হয়নি।",
    agree: "✅ হ্যাঁ, আমি রাজি", disagree: "❌ না", signInstead: "✍️ সই করুন",
    signHere: "বাক্সে সই করুন বা আঙুলের ছাপ দিন", saveSignature: "সই সেভ করুন", clear: "মুছুন",
    offlineVoice: "ভয়েসের জন্য ইন্টারনেট নেই। উত্তর ট্যাপ বা টাইপ করুন।",
    savedOffline: "এই ফোনে সেভ হয়েছে। নেটওয়ার্ক এলে আপলোড হবে।",
  },
  kn: {
    consentAsk: "ನೀವು ಉತ್ತರಿಸಲು ಒಪ್ಪುತ್ತೀರಾ? ಹೌದು ಅಥವಾ ಇಲ್ಲ ಎಂದು ಹೇಳಿ.",
    consentDeclined: "ಸರಿ, ಧನ್ಯವಾದ. ಏನನ್ನೂ ಉಳಿಸಿಲ್ಲ.",
    agree: "✅ ಹೌದು, ನಾನು ಒಪ್ಪುತ್ತೇನೆ", disagree: "❌ ಇಲ್ಲ", signInstead: "✍️ ಸಹಿ ಮಾಡಿ",
    signHere: "ಪೆಟ್ಟಿಗೆಯಲ್ಲಿ ಸಹಿ ಮಾಡಿ ಅಥವಾ ಹೆಬ್ಬೆರಳು ಒತ್ತಿ", saveSignature: "ಸಹಿ ಉಳಿಸಿ", clear: "ಅಳಿಸಿ",
    offlineVoice: "ಧ್ವನಿಗೆ ಇಂಟರ್ನೆಟ್ ಇಲ್ಲ. ಉತ್ತರವನ್ನು ಟ್ಯಾಪ್ ಅಥವಾ ಟೈಪ್ ಮಾಡಿ.",
    savedOffline: "ಈ ಫೋನ್‌ನಲ್ಲಿ ಉಳಿಸಲಾಗಿದೆ. ನೆಟ್‌ವರ್ಕ್ ಬಂದಾಗ ಅಪ್‌ಲೋಡ್ ಆಗುತ್ತದೆ.",
  },
  te: {
    consentAsk: "మీరు జవాబు ఇవ్వడానికి అంగీకరిస్తారా? అవును లేదా కాదు అని చెప్పండి.",
    consentDeclined: "సరే, ధన్యవాదాలు. ఏదీ సేవ్ చేయలేదు.",
    agree: "✅ అవును, నేను అంగీకరిస్తున్నాను", disagree: "❌ కాదు", signInstead: "✍️ సంతకం చేయండి",
    signHere: "బాక్స్‌లో సంతకం చేయండి లేదా వేలిముద్ర వేయండి", saveSignature: "సంతకం సేవ్ చేయండి", clear: "తుడిచివేయండి",
    offlineVoice: "వాయిస్‌కు ఇంటర్నెట్ లేదు. జవాబు ట్యాప్ లేదా టైప్ చేయండి.",
    savedOffline: "ఈ ఫోన్‌లో సేవ్ అయింది. నెట్‌వర్క్ వచ్చినప్పుడు అప్‌లోడ్ అవుతుంది.",
  },
};

export function ui(lang) {
  const t = { ...UI.en, ...UI_FIELD.en, ...(UI[lang] || {}), ...(UI_FIELD[lang] || {}), ...(UI_EXTRA[lang] || {}) };
  return new Proxy({}, { get: (_, k) => t[k] ?? k });
}

export const fill = (s, vars) => String(s).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");

export const TYPE_LABELS = {
  yesno: "Yes / No",
  number: "Number",
  number_list: "List of numbers (e.g. ages)",
  date: "Date",
  choice: "Choice (pick one)",
  text: "Free text",
  text_list: "List of names (one per member)",
};
