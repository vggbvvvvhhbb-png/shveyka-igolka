/**
 * Эталонное тело для измерений поставщика (FS-16).
 *
 * Curated-сеты реальных мерок FreeSewing лежат на их сервере, а сеть к нему
 * из этой среды недоступна (проверено 05.12.2026). Поэтому эталон — свой,
 * и это отмечено честно: карта ловушек (FS-16) числит эту ловушку закрытой
 * частично.
 *
 * Тело нужно не для красоты, а для воспроизводимости измерений: матрица
 * возможностей, карта ветвлений и константа Липшица считаются на одном и
 * том же теле, иначе числа не сравнимы между прогонами.
 *
 * Мерки записаны в двух словарях сразу: в словаре поставщика (chest, waist,
 * hips и прочие) и в нашем (bust, waist, hip, neckGirth…). Так один и тот же
 * эталон годится и для прямой сборки шаблона, и для проверки перевода мерок.
 *
 * Значения правдоподобны, но это не тело конкретного человека: это опорная
 * точка измерений.
 */
export const REFERENCE_BODY: Record<string, number> = {
  // Словарь поставщика: обхваты.
  ankle: 230,
  biceps: 320,
  bustFront: 430,
  bustPointToUnderbust: 250,
  bustSpan: 180,
  chest: 900,
  crossSeam: 720,
  crossSeamFront: 280,
  crotchDepth: 280,
  head: 560,
  heel: 250,
  highBust: 880,
  highBustFront: 430,
  hips: 960,
  hpsToBust: 280,
  hpsToWaistBack: 440,
  hpsToWaistFront: 420,
  inseam: 780,
  knee: 550,
  neck: 360,
  seat: 960,
  seatBack: 500,
  shoulderSlope: 25,
  shoulderToElbow: 300,
  shoulderToShoulder: 400,
  shoulderToWrist: 560,
  underbust: 780,
  upperLeg: 560,
  waist: 780,
  waistBack: 400,
  waistToArmpit: 200,
  waistToFloor: 1050,
  waistToHips: 200,
  waistToKnee: 560,
  waistToSeat: 200,
  waistToUnderbust: 350,
  waistToUpperLeg: 200,
  wrist: 160,

  // Наш словарь: те же обхваты и длины своими именами.
  bust: 900,
  hip: 960,
  neckGirth: 360,
  armGirth: 320,
  underarmLength: 200,
};

/**
 * Мерка, по которой идёт сканирование непрерывности (CT-7).
 *
 * Обхват груди — самая «протяжённая» мерка шаблонов: от неё зависят и длина,
 * и ширина, поэтому она лучше всего показывает разрывы построения.
 */
export const REFERENCE_SCAN_MEASUREMENT = "chest";

/**
 * Мерки, по которым стоит сканировать.
 *
 * Обхват груди, талии и бёдер: три размера, по которым строится каркас
 * изделия. У брюк груди нет — там талия и бёдра.
 */
export const SCAN_CANDIDATES = ["chest", "waist", "hips"] as const;
