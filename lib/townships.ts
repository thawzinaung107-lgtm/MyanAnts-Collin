/** Yangon / Mandalay township lists (CLAUDE.md appendix). */
export const TOWNSHIPS: Record<'yangon' | 'mandalay', string[]> = {
  yangon: [
    'Hlaing', 'Yankin', 'Tamwe', 'Mayangon', 'Sanchaung', 'Bahan',
    'Dagon', 'Kamayut', 'Insein', 'North Okkalapa', 'South Okkalapa',
    'Thaketa', 'Mingaladon', 'Shwepyitha', 'Hlaing Tharyar',
    'North Dagon', 'South Dagon', 'East Dagon',
    'Latha', 'Pabedan', 'Kyauktada', 'Botahtaung', 'Pazundaung',
    'Mingala Taungnyunt', 'Thingangyun', 'Dawbon',
  ],
  mandalay: [
    'Chanmyathazi', 'Mahaaungmyay', 'Chanayethazan',
    'Pyigyidagun', 'Amarapura', 'Patheingyi',
  ],
}

const TOWNSHIP_BURMESE: Record<string, string> = {
  Hlaing: 'လှိုင်',
  Yankin: 'ရန်ကင်း',
  Tamwe: 'တာမွေ',
  Mayangon: 'မရမ်းကုန်း',
  Sanchaung: 'စမ်းချောင်း',
  Bahan: 'ဗဟန်း',
  Dagon: 'ဒဂုံ',
  Kamayut: 'ကမာရွတ်',
  Insein: 'အင်းစိန်',
  'North Okkalapa': 'မြောက်ဥက္ကလာပ',
  'South Okkalapa': 'တောင်ဥက္ကလာပ',
  Thaketa: 'သာကေတ',
  Mingaladon: 'မင်္ဂလာဒုံ',
  Shwepyitha: 'ရွှေပြည်သာ',
  'Hlaing Tharyar': 'လှိုင်သာယာ',
  'North Dagon': 'မြောက်ဒဂုံ',
  'South Dagon': 'တောင်ဒဂုံ',
  'East Dagon': 'အရှေ့ဒဂုံ',
  Latha: 'လသာ',
  Pabedan: 'ပန်းဘဲတန်',
  Kyauktada: 'ကျောက်တံတား',
  Botahtaung: 'ဗိုလ်တထောင်',
  Pazundaung: 'ပုဇွန်တောင်',
  'Mingala Taungnyunt': 'မင်္ဂလာတောင်ညွန့်',
  Thingangyun: 'သင်္ဃန်းကျွန်း',
  Dawbon: 'ဒေါပုံ',
  Chanmyathazi: 'ချမ်းမြသာစည်',
  Mahaaungmyay: 'မဟာအောင်မြေ',
  Chanayethazan: 'ချမ်းအေးသာစံ',
  Pyigyidagun: 'ပြည်ကြီးတံခွန်',
  Amarapura: 'အမရပူရ',
  Patheingyi: 'ပုသိမ်ကြီး',
}

/** Lower-cased alias (English or Burmese) → canonical township name. */
export const TOWNSHIP_ALIASES = new Map<string, string>()
for (const name of Object.values(TOWNSHIPS).flat()) {
  TOWNSHIP_ALIASES.set(name.toLowerCase(), name)
  const burmese = TOWNSHIP_BURMESE[name]
  if (burmese) TOWNSHIP_ALIASES.set(burmese, name)
}
