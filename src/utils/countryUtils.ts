export interface CountryItem {
  code: string;
  localizedName: string;
  englishName: string;
}

const ISO2_CODES = [
  'AE','AF','AL','AM','AO','AR','AT','AU','AZ','BA','BD','BE','BG','BH','BO','BR','BY','CA','CH','CL','CN','CO','CR','CU','CY','CZ',
  'DE','DK','DO','DZ','EC','EE','EG','ES','ET','FI','FR','GB','GE','GH','GR','GT','HK','HN','HR','HU','ID','IE','IL','IN','IQ','IR',
  'IS','IT','JM','JO','JP','KE','KG','KH','KR','KW','KZ','LB','LK','LT','LU','LV','LY','MA','MD','ME','MK','MM','MN','MX','MY','NG',
  'NI','NL','NO','NP','NZ','OM','PA','PE','PH','PK','PL','PR','PS','PT','PY','QA','RO','RS','RU','SA','SD','SE','SG','SI','SK','SN',
  'SV','SY','TH','TJ','TM','TN','TR','TW','TZ','UA','UG','US','UY','UZ','VE','VN','YE','ZA','ZM','ZW'
];

export function isValidIso2(code?: string | null): boolean {
  if (!code) return false;
  return /^[A-Z]{2}$/.test(code.trim().toUpperCase());
}

export function normalizeIso2(code?: string | null, fallback = 'US'): string {
  if (code && isValidIso2(code)) return code.trim().toUpperCase();
  return fallback;
}

export function getLocalizedCountryName(code: string, lang: 'en' | 'ar' = 'en'): string {
  const upper = normalizeIso2(code, 'US');
  try {
    const dn = new Intl.DisplayNames([lang === 'ar' ? 'ar' : 'en'], { type: 'region' });
    return dn.of(upper) || upper;
  } catch {
    return upper;
  }
}

export function getAllCountriesSorted(lang: 'en' | 'ar' = 'en'): CountryItem[] {
  let dnLocal: Intl.DisplayNames | null = null;
  let dnEn: Intl.DisplayNames | null = null;
  try {
    dnLocal = new Intl.DisplayNames([lang === 'ar' ? 'ar' : 'en'], { type: 'region' });
    dnEn = new Intl.DisplayNames(['en'], { type: 'region' });
  } catch {
    // Fallback to codes
  }

  return ISO2_CODES.map((code) => ({
    code,
    localizedName: dnLocal?.of(code) || code,
    englishName: dnEn?.of(code) || code
  })).sort((a, b) => a.localizedName.localeCompare(b.localizedName, lang === 'ar' ? 'ar' : 'en'));
}
