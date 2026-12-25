export type ToolId =
  | 'json'
  | 'diff'
  | 'jwt'
  | 'encode'
  | 'security'
  | 'regex'
  | 'timestamp'
  | 'color';

export type ToolCategoryId = 'data' | 'security' | 'web';

export interface ToolDefinition {
  id: ToolId;
  category: ToolCategoryId;
  title: string;
  shortTitle: string;
  description: string;
  keywords: string[];
}

export const TOOL_CATEGORIES: { id: ToolCategoryId; label: string }[] = [
  { id: 'data', label: 'التنسيق والبيانات' },
  { id: 'security', label: 'الترميز والأمان' },
  { id: 'web', label: 'الويب والتحليل' },
];

export const TOOLS: ToolDefinition[] = [
  {
    id: 'json',
    category: 'data',
    title: 'منسّق ومُدقّق JSON',
    shortTitle: 'منسّق JSON',
    description: 'تنسيق وضغط وفحص بيانات JSON مع عرض شجري تفاعلي وترتيب المفاتيح.',
    keywords: ['json', 'format', 'minify', 'validate', 'tree', 'تنسيق', 'بيانات', 'مدقق'],
  },
  {
    id: 'diff',
    category: 'data',
    title: 'مقارنة النصوص والكود',
    shortTitle: 'مقارنة الكود',
    description: 'مقارنة سطر بسطر بين نصين أو مقطعي كود مع توضيح الإضافات والحذف.',
    keywords: ['diff', 'compare', 'code', 'text', 'مقارنة', 'فروق', 'كود'],
  },
  {
    id: 'jwt',
    category: 'security',
    title: 'مُفكّك JWT',
    shortTitle: 'مُفكّك JWT',
    description: 'فك تشفير وتحليل رموز JSON Web Token وفحص تواريخ الصلاحية محلياً.',
    keywords: ['jwt', 'token', 'decode', 'auth', 'bearer', 'توكن', 'مصادقة'],
  },
  {
    id: 'encode',
    category: 'security',
    title: 'مُرمّز Base64 و URL و HTML',
    shortTitle: 'الترميز وفكه',
    description: 'تحويل النصوص (بما فيها العربية) إلى Base64 وترميز الروابط وكيانات HTML.',
    keywords: ['base64', 'url', 'encode', 'decode', 'html', 'entities', 'ترميز', 'فك'],
  },
  {
    id: 'security',
    category: 'security',
    title: 'مولّد الهاش و UUID وكلمات المرور',
    shortTitle: 'الهاش و UUID',
    description: 'توليد SHA-256/512 ومعرفات UUID v4 وكلمات مرور عشوائية آمنة باستخدام Web Crypto.',
    keywords: ['hash', 'sha256', 'sha512', 'uuid', 'password', 'crypto', 'هاش', 'كلمة مرور', 'امان'],
  },
  {
    id: 'regex',
    category: 'web',
    title: 'مختبر التعبيرات النمطية',
    shortTitle: 'مختبر Regex',
    description: 'اختبار التعبيرات النمطية مباشرة مع تظليل التطابقات وجدول المجموعات والاستبدال.',
    keywords: ['regex', 'regexp', 'match', 'replace', 'pattern', 'تعبير نمطي', 'بحث'],
  },
  {
    id: 'timestamp',
    category: 'web',
    title: 'محوّل الأوقات والتواريخ',
    shortTitle: 'محوّل الأوقات',
    description: 'التحويل الفوري بين Unix Timestamp وتنسيقات ISO وUTC والتوقيت المحلي.',
    keywords: ['timestamp', 'unix', 'epoch', 'date', 'time', 'iso', 'utc', 'وقت', 'تاريخ'],
  },
  {
    id: 'color',
    category: 'web',
    title: 'محوّل ومُدقّق تباين الألوان',
    shortTitle: 'الألوان والتباين',
    description: 'تحويل HEX وRGB وHSL مع فحص تباين WCAG وتوليد تدرجات لونية متناسقة.',
    keywords: ['color', 'hex', 'rgb', 'hsl', 'wcag', 'contrast', 'لون', 'الوان', 'تباين'],
  },
];
