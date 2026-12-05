/**
 * Строка атрибуции поставщика: одна на весь продукт.
 *
 * Бейдж в интерфейсе и строка в PDF должны говорить одно и то же: человек
 * гуглит «Основа: FreeSewing Жакет (Jaeger) v4.10.2, MIT» и находит ровно
 * то, что построило его выкройку (FS-18, §3.3). Если у бейджа и у PDF будут
 * разные формулировки, одно из двух окажется врёт.
 *
 * Формат строки задан конституцией (§3.3): «Основа: <поставщик> <шаблон>
 * v<версия>, <лицензия>, мерки ваши».
 */
export function supplierAttribution(input: {
  /** Имя поставщика для человека: «FreeSewing». */
  supplierName: string;
  /** Название шаблона: «Жакет (Jaeger)». */
  templateLabel: string;
  /** Версия поставщика: «4.10.2». */
  version: string;
  /** Лицензия на код: «MIT». */
  licenseCode: string;
}): string {
  return `Основа: ${input.supplierName} ${input.templateLabel} v${input.version}, ${input.licenseCode}, мерки ваши`;
}
