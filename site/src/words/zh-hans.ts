import { after } from './han.ts';
import type { Words } from './en.ts';

const number = new Intl.NumberFormat('zh-Hans');

export const zhHans: Words = {
  tag: 'zh-Hans',
  self: '简体中文',
  field: 'zh',
  fonts: () => Promise.all([import('@mokiea/fonts-cjk/sc/400.css'), import('@mokiea/fonts-cjk/sc/600.css')]),
  stack: ['Mokiea Sans', 'Mokiea Sans SC', 'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', 'sans-serif'],
  description: '在地图上看各个国家和地区的品牌、运营商、航空公司和机场，查一个域名、号码、网络代码或 IP 地址属于谁。',

  search: '搜索',
  hint: '国家、品牌、域名、电话、IP',
  clear: '清除',
  back: '返回',
  close: '关闭',
  language: '语言',
  map: '世界地图',
  failed: '数据没有加载成功。',
  reload: '重新加载',
  retry: '再试一次',
  looking: '正在查询…',
  unlisted: '没有网络在使用这个地址，可能是内网或保留地址。',

  kinds: '类别',
  types: '细分',
  empty: '这里还没有收录。',
  missing: '没有找到。可以输入国家、品牌、域名、电话、国际区号、航班号、机场、网络代码、AS 号或 IP 地址。',
  region: '国家和地区',
  brands: (total) => `${number.format(total)} 家`,
  airports: (total) => `${number.format(total)} 个机场`,
  regions: (total) => `${number.format(total)} 个国家和地区`,

  website: '网站',
  phone: '电话',
  airlineCode: '航司代码',
  airportCode: '机场代码',
  position: '位置',
  networkCode: '网络代码',
  asNumber: 'AS 号',
  network: '网络',
  addresses: 'IP 地址',
  ranges: (total) => `${number.format(total)} 个 IP 段`,
  copy: (value) => after('复制', value),
  copied: (value) => after('已复制', value),
  copyFailed: '没有复制成功',

  data: {
    title: '数据',
    brands: '品牌',
    carriers: '运营商',
    airlines: '航空公司',
    airports: '机场',
    callingCodes: '国际区号',
    domains: '域名',
    link: '链接',
    command: 'curl 命令',
    download: '下载',
    view: '在新标签页打开',
    contacts: '通讯录',
    calls: '来电时显示名字和图标',
    anyone: '用户名和密码随便填',
    signIn: '登录',
    file: '文件',
    book: '地区',
    books: { all: '全部', cn: '中国内地', hk: '香港' },
  },

  kind: { telecom: '通信', travel: '出行', stay: '住宿', money: '金融', food: '餐饮', shop: '购物', fun: '文娱', software: '软件', public: '公共服务', life: '生活', other: '其他' },
  type: { telecom: '运营商', airline: '航空公司', railway: '铁路', streaming: '影音', 'online-shopping': '网店', parking: '停车和过路' },
  place: { hk: '香港', mo: '澳门', cn: '中国内地', cd: '刚果（金）', cg: '刚果（布）', mm: '缅甸', ps: '巴勒斯坦', none: '不分地区' },

  kit: {
    common: { close: '关闭' },
    form: { copy: '复制', copyOf: (label) => `复制 ${label}`, copied: '已复制', copyFailed: '没有复制成功' },
  },
};
