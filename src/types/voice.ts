export type PrebuiltVoiceName = "Kore" | "Charon" | "Zephyr" | "Puck" | "Fenrir";

export type SynthesisQuality = "expressive" | "fast";

export type ActiveTab = "studio" | "dialogue" | "video_dub" | "history" | "plans" | "admin";

export type SubscriptionPlanId = "free" | "starter_100k" | "pro_200k";

export interface SubscriptionPlan {
  id: SubscriptionPlanId;
  name: string;
  priceLabel: string;
  priceUsd: number;
  monthlyCharLimit: 10000 | 100000 | 200000;
  charLimitLabel: string;
  summary: string;
  features: string[];
  recommended?: boolean;
}

export const SUBSCRIPTION_PLANS: SubscriptionPlan[] = [
  {
    id: "free",
    name: "Qorshaha Bilaashka",
    priceLabel: "$0",
    priceUsd: 0,
    monthlyCharLimit: 10000,
    charLimitLabel: "10,000 xaraf / bishii",
    summary: "Ku tijaabi codadka Soomaaliga ilaa 10k xaraf bishii.",
    features: [
      "Ilaa 10,000 xaraf bishii oo bilaash ah",
      "5 cod oo Soomaali ah & 9 shucuur cod",
      "Soo dejinta cod WAV & Video MP4",
    ],
  },
  {
    id: "starter_100k",
    name: "Qorshaha Plus (100k)",
    priceLabel: "$0.25",
    priceUsd: 0.25,
    monthlyCharLimit: 100000,
    charLimitLabel: "100,000 xaraf / bishii",
    summary: "Ku habboon abuurayaasha muuqallada, casharrada, iyo sheekooyinka.",
    features: [
      "100,000 xaraf bishii (10x ka badan bilaashka)",
      "Dhammaan lahjadaha & shucuurta codka",
      "Wada-hadal laba cod ah & Video MP4 aan xad lahayn",
      "Kaydka qoraallada oo ku xiran akoonkaaga",
    ],
  },
  {
    id: "pro_200k",
    name: "Qorshaha Pro (200k)",
    priceLabel: "$0.50",
    priceUsd: 0.50,
    monthlyCharLimit: 200000,
    charLimitLabel: "200,000 xaraf / bishii",
    summary: "Loogu talagalay warbaahinta, barnaamijyada dhaadheer, iyo ganacsiyada.",
    features: [
      "200,000 xaraf bishii (20x ka badan bilaashka)",
      "Mudnaanta safka shaqada ee degdegga ah",
      "Dhammaan codadka, lahjadaha & 9 shucuur cod",
      "Taageero toos ah oo WhatsApp ah",
    ],
    recommended: true,
  },
];

export interface EmotionPreset {
  id: string;
  label: string;
  shortHint: string;
  promptTone: string;
}

export const EMOTION_PRESETS: EmotionPreset[] = [
  {
    id: "neutral",
    label: "Dhexdhexaad & Xirfadle",
    shortHint: "Cod xasilloon, miisaaman oo rasmi ah",
    promptTone: "Deliver with a calm, balanced, poised, and professional emotional tone.",
  },
  {
    id: "joyful",
    label: "Farxad & Dhiirigelin",
    shortHint: "Cod faraxsan oo tamar iyo rajo leh",
    promptTone: "Speak with genuine joy, uplifting warmth, bright smiling energy, and encouraging enthusiasm.",
  },
  {
    id: "empathetic",
    label: "Murugo & Naxariis",
    shortHint: "Cod qalbiga taabanaya oo naxariis iyo murugo leh",
    promptTone: "Speak with deep empathy, tender sorrow, soft heartfelt compassion, and emotional sincerity.",
  },
  {
    id: "dramatic",
    label: "Xamaasad & Xooggan",
    shortHint: "Cod xamaasad leh oo riwaayad iyo awood leh",
    promptTone: "Speak with passionate dramatic intensity, gripping excitement, dynamic vocal emphasis, and powerful conviction.",
  },
  {
    id: "calm",
    label: "Deggan & Raaxo leh",
    shortHint: "Cod jilicsan oo nabad iyo degenaansho leh",
    promptTone: "Speak slowly and gently with a soothing, peaceful, comforting, and relaxed tone.",
  },
  {
    id: "urgent",
    label: "Digniin & Culus",
    shortHint: "Cod culus oo degdeg iyo muhiimad weyn leh",
    promptTone: "Speak with serious urgency, firm authority, weighty gravity, and breaking-news importance.",
  },
  {
    id: "friendly",
    label: "Saaxiibtinimo & Kaftan",
    shortHint: "Cod furfuran oo diiran sida sheeko saaxiib",
    promptTone: "Speak in a cheerful, warm, approachable, smiling conversational tone as if talking to a close friend.",
  },
  {
    id: "curious",
    label: "Yaab & Xiiso leh",
    shortHint: "Cod yaab iyo xiiso gelin leh",
    promptTone: "Speak with lively curiosity, wonder, intrigued anticipation, and engaging storytelling inflection.",
  },
  {
    id: "reverent",
    label: "Qushuuc & Wacdi",
    shortHint: "Cod xushmad iyo xikmad qoto dheer leh",
    promptTone: "Speak with solemn reverence, deep respect, thoughtful gravity, and spiritual calm.",
  },
];

export interface VoicePersona {
  id: PrebuiltVoiceName;
  somaliName: string;
  genderLabel: string;
  roleTitle: string;
  description: string;
}

export interface StylePreset {
  id: string;
  label: string;
  promptStyle: string;
  shortHint: string;
}

export interface SomaliSample {
  id: string;
  label: string;
  text: string;
  recommendedVoice: PrebuiltVoiceName;
  recommendedStyleId: string;
  recommendedEmotionId?: string;
}

export interface DialogueLine {
  id: string;
  speaker: string;
  text: string;
}

export interface DialogueSpeaker {
  id: string;
  name: string;
  voiceName: PrebuiltVoiceName;
  emotionId: string;
}

export interface GeneratedClip {
  id: string;
  mode: "single" | "dialogue";
  title: string;
  textPreview: string;
  fullText: string;
  voiceName: PrebuiltVoiceName;
  styleLabel: string;
  stylePrompt: string;
  quality: SynthesisQuality;
  modelUsed: string;
  createdAt: string;
  durationSeconds?: number;
  audioUrl?: string;
  dialogueLines?: DialogueLine[];
  speakers?: Array<{ name: string; voiceName: PrebuiltVoiceName; style: string }>;
  speakerA?: { name: string; voiceName: PrebuiltVoiceName; style: string };
  speakerB?: { name: string; voiceName: PrebuiltVoiceName; style: string };
}

export interface VideoDubSpeaker {
  id: string;
  label: string;
  gender: "male" | "female" | "unknown";
  voiceName: PrebuiltVoiceName;
  emotionId: string;
  styleId: string;
  pitchSemitones: number;
  notes?: string;
}

export interface VideoDubSegment {
  id: string;
  speakerId: string;
  startSec: number;
  endSec: number;
  originalText: string;
  somaliText: string;
}

export interface VideoDubAnalysis {
  sessionId: string;
  videoDurationSec: number;
  hasAudio: boolean;
  width: number;
  height: number;
  detectedLanguage: string;
  originalTranscript: string;
  somaliScript: string;
  recommendedEmotion: string;
  summary: string;
  speakers: VideoDubSpeaker[];
  segments: VideoDubSegment[];
}

export const VOICE_PERSONAS: VoicePersona[] = [
  {
    id: "Kore",
    somaliName: "Xaliimo",
    genderLabel: "Dheddig",
    roleTitle: "Turjumaan & Wariye Rasmi ah",
    description: "Cod Soomaali deggan oo faseex ah, si cad u dhawaaqa xarfaha c, x, q, iyo dh.",
  },
  {
    id: "Charon",
    somaliName: "Cabdi",
    genderLabel: "Lab",
    roleTitle: "Turjumaan Qoto Dheer",
    description: "Cod rag oo culus oo xasilloon, lahjad Soomaali rasmi ah oo ku fiican warbixinnada.",
  },
  {
    id: "Zephyr",
    somaliName: "Hodan",
    genderLabel: "Dheddig",
    roleTitle: "Sheeko-yaqaan & Waxbarasho",
    description: "Cod diiran oo dabiici ah, leh laxan Soomaali sax ah oo ku fiican sheekooyinka.",
  },
  {
    id: "Puck",
    somaliName: "Sharmaarke",
    genderLabel: "Lab",
    roleTitle: "Cod Firfircoon oo Casri ah",
    description: "Cod furfuran oo dhakhso leh, leh dhawaaq Soomaali nadiif ah oo wada-hadalka ku fiican.",
  },
  {
    id: "Fenrir",
    somaliName: "Guuleed",
    genderLabel: "Lab",
    roleTitle: "Khudbad & Suugaan",
    description: "Cod adag oo haybad leh, ku habboon gabayada, taariikhda, iyo khudbadaha waaweyn.",
  },
];

export const STYLE_PRESETS: StylePreset[] = [
  {
    id: "interpreter",
    label: "Turjumaan Rasmi ah",
    shortHint: "Af-Soomaali faseex ah oo leh dhawaaq iyo hakad dabiici ah",
    promptStyle:
      "Native Somali simultaneous interpreter speaking authentic Standard Somali with genuine Somali accent, crisp pharyngeal 'c' and 'x', distinct uvular 'q', retroflex 'dh', accurate long vowels (aa/ee/ii/oo/uu), and measured broadcast clarity.",
  },
  {
    id: "news",
    label: "Wariye Wararka",
    shortHint: "Cod toosan oo haybad leh sida idaacadaha Soomaalida",
    promptStyle:
      "Professional native Somali broadcast news anchor (BBC Somali / VOA Somali style) delivering Somali news with authentic Horn of Africa Somali accent, confident rhythm, and crisp articulation.",
  },
  {
    id: "mogadishu",
    label: "Lahjadda Muqdisho",
    shortHint: "Dhawaaq dabiici ah oo leh laxanka Koonfurta / Muqdisho",
    promptStyle:
      "Native Somali speaker from Mogadishu with warm, natural southern Somali intonation, authentic colloquial rhythm, clear Somali vowel melody, and expressive professional delivery.",
  },
  {
    id: "hargeisa",
    label: "Lahjadda Hargeysa",
    shortHint: "Dhawaaq dabiici ah oo leh laxanka Waqooyiga / Hargeysa",
    promptStyle:
      "Native Somali speaker from Hargeisa with authentic northern Somali cadence, crisp traditional articulation of 'dh', 'q', 'x', and 'c', and natural Somali broadcast poise.",
  },
  {
    id: "storyteller",
    label: "Sheeko & Suugaan",
    shortHint: "Cod diiran oo dareen iyo laxan suugaaneed leh",
    promptStyle:
      "Warm, expressive native Somali storyteller narrating Somali prose and heritage with gentle emotion, poetic cadence, and authentic Somali pronunciation.",
  },
  {
    id: "educator",
    label: "Macallin & Sharaxaad",
    shortHint: "Cod deggan oo waxbarasho iyo faahfaahin ah",
    promptStyle:
      "Patient, articulate native Somali teacher explaining concepts clearly with deliberate Somali vowel lengths and natural pauses so every listener understands effortlessly.",
  },
];

export const SOMALI_SAMPLES: SomaliSample[] = [
  {
    id: "news_bulletin",
    label: "Warbixin Wararka",
    recommendedVoice: "Kore",
    recommendedStyleId: "news",
    recommendedEmotionId: "urgent",
    text: "Subax wanaagsan dhageystayaal. Wararka saaka waxaa ugu muhiimsan shirka horumarinta tiknoolajiyadda iyo waxbarashada casriga ah ee ka furmay magaalada Muqdisho. Khubarada ka qayb galaysa ayaa xoogga saaraya sidii afka Soomaaliga loogu horumarin lahaa aaladaha codka iyo turjumaadda tooska ah.",
  },
  {
    id: "interpreter_speech",
    label: "Khudbad Turjumaan",
    recommendedVoice: "Charon",
    recommendedStyleId: "interpreter",
    recommendedEmotionId: "neutral",
    text: "Mudanayaal iyo marwooyin, soo dhawaada kulankan muhiimka ah. Ujeeddada aan maanta halkan isugu nimid waa inaan xoojinno iskaashiga ganacsiga, ilaalinta deegaanka, iyo fursadaha shaqo abuurka dhallinyarada gobolka.",
  },
  {
    id: "somali_story",
    label: "Sheeko Dhaqameed",
    recommendedVoice: "Zephyr",
    recommendedStyleId: "storyteller",
    recommendedEmotionId: "curious",
    text: "Beri baa waxaa jiray oday xikmad badan oo degenaa meel dooxo cagaaran ah. Maalin kasta carruurta tuulada ayaa u imaan jirtay si ay uga dhageystaan sheekooyinka geesinimada, runta, iyo sida bulshadu isugu tiirsanaato waqtiyada adag.",
  },
  {
    id: "lesson_guide",
    label: "Cashar Waxbarasho",
    recommendedVoice: "Puck",
    recommendedStyleId: "educator",
    recommendedEmotionId: "friendly",
    text: "Casharkeena maanta waxaan ku baran doonaa sida loo qoro qoraal Soomaali ah oo sax ah. Xusuusnow in shaqallada dhaadheer sida aa, ee, ii, oo, iyo uu ay beddelaan macnaha erayga, sidaas darteed waa muhiim in si taxaddar leh loo qoro looguna dhawaaqo.",
  },
];
