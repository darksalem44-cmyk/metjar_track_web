/**
 * القيمة إن غيّرها المدير، وإلا undefined فلا تُرسل: الحساب المعروض قد يكون من قائمة قديمة،
 * وما لم يغيّره المدير يبقى كما هو في الخادم الآن.
 */
export const ifChanged = <T>(value: T, shown: T): T | undefined => (value === shown ? undefined : value);
