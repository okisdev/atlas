import { after } from './han.ts';
import type { Words } from './en.ts';

const number = new Intl.NumberFormat('zh-Hant-HK');

export const zhHant: Words = {
  tag: 'zh-Hant-HK',
  self: '繁體中文',
  field: 'zhHant',
  fonts: () => Promise.all([import('@mokiea/fonts-cjk/hk/400.css'), import('@mokiea/fonts-cjk/hk/600.css')]),
  stack: ['Mokiea Sans', 'Mokiea Sans HK', 'PingFang HK', 'PingFang TC', 'Microsoft JhengHei', 'Noto Sans HK', 'sans-serif'],
  description: '在地圖上看各個國家和地區的品牌、營運商、航空公司和機場，查一個域名、號碼、網絡代碼或 IP 地址屬於誰。',

  search: '搜尋',
  hint: '國家、品牌、域名、電話、IP',
  clear: '清除',
  back: '返回',
  close: '關閉',
  language: '語言',
  map: '世界地圖',
  failed: '資料未能載入。',
  reload: '重新載入',
  retry: '再試一次',
  looking: '正在查詢…',
  unlisted: '沒有網絡在使用這個地址，可能是內網或保留地址。',

  kinds: '類別',
  types: '細分',
  empty: '這裏還沒有收錄。',
  missing: '找不到。可以輸入國家、品牌、域名、電話、國際電話區號、航班編號、機場、網絡代碼、AS 號碼或 IP 地址。',
  region: '國家和地區',
  brands: (total) => `${number.format(total)} 家`,
  airports: (total) => `${number.format(total)} 個機場`,
  regions: (total) => `${number.format(total)} 個國家和地區`,

  website: '網站',
  phone: '電話',
  airlineCode: '航司代碼',
  airportCode: '機場代碼',
  position: '位置',
  networkCode: '網絡代碼',
  asNumber: 'AS 號碼',
  network: '網絡',
  addresses: 'IP 地址',
  ranges: (total) => `${number.format(total)} 個 IP 段`,
  copy: (value) => after('複製', value),
  copied: (value) => after('已複製', value),
  copyFailed: '未能複製',

  data: {
    title: '資料',
    brands: '品牌',
    carriers: '營運商',
    airlines: '航空公司',
    airports: '機場',
    callingCodes: '國際電話區號',
    domains: '域名',
    link: '連結',
    command: 'curl 指令',
    download: '下載',
    view: '在新分頁開啟',
    contacts: '通訊錄',
    calls: '來電時顯示名稱和圖示',
    anyone: '用戶名稱和密碼可隨意填寫',
    signIn: '登入',
    file: '檔案',
    book: '地區',
    books: { all: '全部', cn: '中國內地', hk: '香港' },
  },

  kind: { telecom: '通訊', travel: '出行', stay: '住宿', money: '金融', food: '餐飲', shop: '購物', fun: '文娛', software: '軟件', public: '公共服務', life: '生活', other: '其他' },
  type: { telecom: '營運商', airline: '航空公司', railway: '鐵路', streaming: '影音', 'online-shopping': '網店', parking: '停車和過路' },
  place: { hk: '香港', mo: '澳門', cn: '中國內地', cd: '剛果（金）', cg: '剛果（布）', mm: '緬甸', ps: '巴勒斯坦', none: '不分地區' },

  kit: {
    common: { close: '關閉' },
    form: { copy: '複製', copyOf: (label) => `複製 ${label}`, copied: '已複製', copyFailed: '未能複製' },
  },
};
