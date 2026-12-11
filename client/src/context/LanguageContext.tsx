import React, { createContext, useContext, useEffect, useState } from 'react';
import { useAuth } from './AuthContext';
import { api } from '../services/api';

export type AppLanguage = 'en' | 'te' | 'hi';

type TranslationDict = Record<string, string>;

const TRANSLATIONS: Record<AppLanguage, TranslationDict> = {
  en: {
    'nav.howItWorks': 'How It Works',
    'nav.ecoMap': 'EcoMap',
    'nav.trackWaste': 'Track Waste',
    'nav.ecoRewards': 'EcoRewards',
    'nav.partnerships': 'Partnerships',
    'nav.signIn': 'Sign In',
    'nav.getStarted': 'Get Started',
    'nav.openPortal': 'Open Portal',
    'nav.logout': 'Logout',
    'nav.overview': 'Overview',
    'nav.registerWaste': 'Register Waste',
    'nav.myWaste': 'My Waste',
    'nav.trackPickup': 'Track Pickup',
    'nav.rewards': 'EcoRewards',
    'nav.community': 'Community',
    'nav.profile': 'Profile',
    'nav.help': 'Help',
    'hero.eyebrow': 'Traceable Plastic & E-Waste Recovery',
    'hero.titleLead': 'Turn Plastic Waste Into a',
    'hero.titleHighlight': 'Better Tomorrow.',
    'hero.subtitle':
      'Register household or institutional plastic and e-waste in seconds, get instant AI sorting guidance, track verified pickups with QR Waste Passports, and earn EcoRewards.',
    'hero.ctaPrimary': 'Register Waste',
    'hero.ctaSecondary': 'Explore Recycling Centers',
    'landing.howTitle': 'How EcoTrace Works',
    'landing.howSubtitle': 'From AI-assisted identification to mass-balance verified material regeneration.',
    'landing.categoriesTitle': 'Supported Plastic Categories & Collection Rates',
    'landing.faqTitle': 'Frequently Asked Questions',
    'auth.signInTitle': 'Sign In to Your Portal',
    'auth.createAccountTitle': 'Create Account',
    'auth.email': 'Email',
    'auth.password': 'Password',
    'auth.signInBtn': 'Sign In',
    'auth.createAccountBtn': 'Create Account',
    'common.loading': 'Loading...',
    'common.save': 'Save Changes',
    'common.retry': 'Retry',
    'common.reload': 'Reload Application',
    'common.errorTitle': 'Something went wrong',
    'common.sectionError': 'This section encountered an error.',
    'chat.title': 'EcoTrace AI Assistant',
    'chat.welcome':
      'Hi! I am EcoTrace AI Assistant. Ask me about plastic resin codes (1-7), e-waste, segregation, rewards, or tracking your batches.',
    'chat.placeholder': 'Ask about Code 4, LDPE, e-waste, rewards...',
    'chat.thinking': 'Thinking...',
    'chat.clear': 'Clear chat',
    'chat.retry': 'Retry',
    'chat.sendFailed': 'Could not reach the assistant. Please try again.',
    'chat.voiceUnsupported': 'Voice input is not supported in this browser.',
    'chat.voiceDenied': 'Microphone access was denied or unavailable.',
    'chat.q1': 'Code 4 (LDPE)',
    'chat.q2': 'What is PET (1)?',
    'chat.q3': 'My rewards',
  },
  te: {
    'nav.howItWorks': 'ఎలా పనిచేస్తుంది',
    'nav.ecoMap': 'EcoMap',
    'nav.trackWaste': 'వ్యర్థాన్ని ట్రాక్ చేయండి',
    'nav.ecoRewards': 'EcoRewards',
    'nav.partnerships': 'భాగస్వామ్యాలు',
    'nav.signIn': 'సైన్ ఇన్',
    'nav.getStarted': 'ప్రారంభించండి',
    'nav.openPortal': 'పోర్టల్ తెరవండి',
    'nav.logout': 'లాగ్ అవుట్',
    'nav.overview': 'అవలోకనం',
    'nav.registerWaste': 'వ్యర్థాన్ని నమోదు చేయండి',
    'nav.myWaste': 'నా వ్యర్థాలు',
    'nav.trackPickup': 'పికప్ ట్రాక్ చేయండి',
    'nav.rewards': 'EcoRewards',
    'nav.community': 'కమ్యూనిటీ',
    'nav.profile': 'ప్రొఫైల్',
    'nav.help': 'సహాయం',
    'hero.eyebrow': 'ట్రేసబుల్ ప్లాస్టిక్ & ఇ-వేస్ట్ రికవరీ',
    'hero.titleLead': 'ప్లాస్టిక్ వ్యర్థాలను మార్చండి',
    'hero.titleHighlight': 'మెరుగైన రేపటి కోసం.',
    'hero.subtitle':
      'సెకన్లలో ప్లాస్టిక్ మరియు ఇ-వేస్ట్‌ను నమోదు చేయండి, తక్షణ AI మార్గదర్శకత్వం పొందండి, QR పాస్‌పోర్ట్‌తో పికప్‌ను ట్రాక్ చేసి EcoRewards సంపాదించండి.',
    'hero.ctaPrimary': 'వ్యర్థాన్ని నమోదు చేయండి',
    'hero.ctaSecondary': 'రీసైక్లింగ్ కేంద్రాలను చూడండి',
    'landing.howTitle': 'EcoTrace ఎలా పనిచేస్తుంది',
    'landing.howSubtitle': 'AI గుర్తింపు నుండి మాస్-బ్యాలెన్స్ ధృవీకరించిన రీసైక్లింగ్ వరకు.',
    'landing.categoriesTitle': 'మద్దతు ఉన్న ప్లాస్టిక్ వర్గాలు & రివార్డ్ రేట్లు',
    'landing.faqTitle': 'తరచుగా అడిగే ప్రశ్నలు',
    'auth.signInTitle': 'మీ పోర్టల్‌లో సైన్ ఇన్ చేయండి',
    'auth.createAccountTitle': 'ఖాతా సృష్టించండి',
    'auth.email': 'ఇమెయిల్',
    'auth.password': 'పాస్‌వర్డ్',
    'auth.signInBtn': 'సైన్ ఇన్',
    'auth.createAccountBtn': 'ఖాతా సృష్టించండి',
    'common.loading': 'లోడ్ అవుతోంది...',
    'common.save': 'మార్పులను సేవ్ చేయండి',
    'common.retry': 'మళ్లీ ప్రయత్నించండి',
    'common.reload': 'యాప్‌ను రీలోడ్ చేయండి',
    'common.errorTitle': 'ఏదో లోపం జరిగింది',
    'common.sectionError': 'ఈ విభాగంలో లోపం ఏర్పడింది.',
    'chat.title': 'EcoTrace AI సహాయకుడు',
    'chat.welcome':
      'నమస్కారం! నేను EcoTrace AI సహాయకుడిని. ప్లాస్టిక్ రెసిన్ కోడ్‌లు (1-7), ఇ-వేస్ట్, రివార్డులు లేదా బ్యాచ్ ట్రాకింగ్ గురించి అడగండి.',
    'chat.placeholder': 'కోడ్ 4, LDPE, ఇ-వేస్ట్, రివార్డులు గురించి అడగండి...',
    'chat.thinking': 'ఆలోచిస్తోంది...',
    'chat.clear': 'చాట్ క్లియర్ చేయండి',
    'chat.retry': 'మళ్లీ ప్రయత్నించండి',
    'chat.sendFailed': 'సహాయకుడిని చేరుకోలేకపోయాము. దయచేసి మళ్లీ ప్రయత్నించండి.',
    'chat.voiceUnsupported': 'ఈ బ్రౌజర్‌లో వాయిస్ ఇన్‌పుట్‌కు మద్దతు లేదు.',
    'chat.voiceDenied': 'మైక్రోఫోన్ అనుమతి నిరాకరించబడింది లేదా అందుబాటులో లేదు.',
    'chat.q1': 'కోడ్ 4 (LDPE)',
    'chat.q2': 'PET (1) అంటే ఏమిటి?',
    'chat.q3': 'నా రివార్డులు',
  },
  hi: {
    'nav.howItWorks': 'यह कैसे काम करता है',
    'nav.ecoMap': 'EcoMap',
    'nav.trackWaste': 'कचरा ट्रैक करें',
    'nav.ecoRewards': 'EcoRewards',
    'nav.partnerships': 'साझेदारी',
    'nav.signIn': 'साइन इन',
    'nav.getStarted': 'शुरू करें',
    'nav.openPortal': 'पोर्टल खोलें',
    'nav.logout': 'लॉग आउट',
    'nav.overview': 'अवलोकन',
    'nav.registerWaste': 'कचरा पंजीकृत करें',
    'nav.myWaste': 'मेरा कचरा',
    'nav.trackPickup': 'पिकअप ट्रैक करें',
    'nav.rewards': 'EcoRewards',
    'nav.community': 'समुदाय',
    'nav.profile': 'प्रोफ़ाइल',
    'nav.help': 'सहायता',
    'hero.eyebrow': 'ट्रेसेबल प्लास्टिक और ई-वेस्ट रिकवरी',
    'hero.titleLead': 'प्लास्टिक कचरे को बदलें',
    'hero.titleHighlight': 'बेहतर कल के लिए।',
    'hero.subtitle':
      'कुछ ही सेकंड में प्लास्टिक और ई-वेस्ट पंजीकृत करें, तुरंत AI मार्गदर्शन पाएं, QR पासपोर्ट से पिकअप ट्रैक करें और EcoRewards कमाएं।',
    'hero.ctaPrimary': 'कचरा पंजीकृत करें',
    'hero.ctaSecondary': 'रीसाइक्लिंग केंद्र देखें',
    'landing.howTitle': 'EcoTrace कैसे काम करता है',
    'landing.howSubtitle': 'AI पहचान से लेकर मास-बैलेंस सत्यापित रीसाइक्लिंग तक।',
    'landing.categoriesTitle': 'समर्थित प्लास्टिक श्रेणियां और दरें',
    'landing.faqTitle': 'अक्सर पूछे जाने वाले प्रश्न',
    'auth.signInTitle': 'अपने पोर्टल में साइन इन करें',
    'auth.createAccountTitle': 'खाता बनाएं',
    'auth.email': 'ईमेल',
    'auth.password': 'पासवर्ड',
    'auth.signInBtn': 'साइन इन',
    'auth.createAccountBtn': 'खाता बनाएं',
    'common.loading': 'लोड हो रहा है...',
    'common.save': 'परिवर्तन सहेजें',
    'common.retry': 'पुनः प्रयास करें',
    'common.reload': 'ऐप रीलोड करें',
    'common.errorTitle': 'कुछ गलत हो गया',
    'common.sectionError': 'इस अनुभाग में त्रुटि आई है।',
    'chat.title': 'EcoTrace AI सहायक',
    'chat.welcome':
      'नमस्ते! मैं EcoTrace AI सहायक हूँ। मुझसे प्लास्टिक रेज़िन कोड (1-7), ई-वेस्ट, रिवॉर्ड्स या बैच ट्रैकिंग के बारे में पूछें।',
    'chat.placeholder': 'कोड 4, LDPE, ई-वेस्ट, रिवॉर्ड्स के बारे में पूछें...',
    'chat.thinking': 'सोच रहा हूँ...',
    'chat.clear': 'चैट साफ़ करें',
    'chat.retry': 'पुनः प्रयास करें',
    'chat.sendFailed': 'सहायक से संपर्क नहीं हो सका। कृपया पुनः प्रयास करें।',
    'chat.voiceUnsupported': 'इस ब्राउज़र में वॉइस इनपुट समर्थित नहीं है।',
    'chat.voiceDenied': 'माइक्रोफ़ोन अनुमति अस्वीकार की गई या उपलब्ध नहीं है।',
    'chat.q1': 'कोड 4 (LDPE)',
    'chat.q2': 'PET (1) क्या है?',
    'chat.q3': 'मेरे रिवॉर्ड्स',
  },
};

interface LanguageContextValue {
  lang: AppLanguage;
  setLang: (next: AppLanguage, persistProfile?: boolean) => void;
  t: (key: string, fallback?: string) => string;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: 'en',
  setLang: () => {},
  t: (k, fb) => fb || k,
});

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [lang, setLangState] = useState<AppLanguage>(() => {
    const saved = localStorage.getItem('ecotrace_lang');
    return saved === 'te' || saved === 'hi' ? saved : 'en';
  });

  useEffect(() => {
    const profLang = user?.profile?.preferredLang;
    if (profLang === 'en' || profLang === 'te' || profLang === 'hi') {
      setLangState(profLang);
      localStorage.setItem('ecotrace_lang', profLang);
    }
  }, [user?.profile?.preferredLang]);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = (next: AppLanguage, persistProfile = true) => {
    setLangState(next);
    localStorage.setItem('ecotrace_lang', next);
    if (persistProfile && user) {
      api.patch('/users/profile', { preferredLang: next }).catch(() => {});
    }
  };

  const t = (key: string, fallback?: string) => {
    return TRANSLATIONS[lang]?.[key] || TRANSLATIONS.en[key] || fallback || key;
  };

  return (
    <LanguageContext.Provider value={{ lang, setLang, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}
