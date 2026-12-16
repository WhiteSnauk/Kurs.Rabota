import { CaseStudyPreset } from './types';

export const CASE_STUDY_PRESETS: CaseStudyPreset[] = [
  {
    id: 'order-processor',
    title: 'Модуль расчёта и валидации заказов (OrderProcessor)',
    subtitle: 'Типовой модуль электронной коммерции: расчёт скидок, налогов, доставки и проверка статуса клиента',
    entryFunction: 'calculateOrderSummary',
    beforeCode: `// Модуль расчёта заказов (версия до оптимизации)
function calculateOrderSummary(items, userType, coupon, region, isExpress) {
  var total = 0;
  var discount = 0;
  var tax = 0;
  var delivery = 0;
  try {
    if (items != null && items.length > 0) {
      for (var i = 0; i < items.length; i++) {
        if (items[i].price > 0 && items[i].qty > 0) {
          total = total + items[i].price * items[i].qty;
        } else {
          console.log('bad item');
        }
      }
      if (userType == 'VIP') {
        if (total > 10000) {
          discount = total * 0.15;
        } else {
          discount = total * 0.1;
        }
      } else if (userType == 'REGULAR') {
        if (total > 5000) {
          discount = total * 0.05;
        }
      }
      if (coupon == 'SPRING20') {
        discount = total * 0.08;
      } else if (coupon == 'WELCOME') {
        if (total > 2000) {
          discount = discount + 300;
        }
      }
      if (discount > total * 0.35) {
        discount = total * 0.35;
      }
      var taxable = total - discount;
      if (region == 'MSK' || region == 'SPB') {
        tax = taxable * 0.2;
        if (isExpress == true) {
          delivery = 450;
        } else if (taxable < 3000) {
          delivery = 250;
        }
      } else {
        tax = taxable * 0.2;
        if (isExpress == true) {
          delivery = 850;
        } else if (taxable < 5000) {
          delivery = 500;
        }
      }
      return {
        subtotal: Math.round(total),
        discount: Math.round(discount),
        tax: Math.round(tax),
        delivery: delivery,
        finalTotal: Math.round(taxable + tax + delivery)
      };
    } else {
      return null;
    }
  } catch (e) {
    return null;
  }
}`,
    afterCode: `const VIP_HIGH_ORDER_THRESHOLD = 10000;
const VIP_HIGH_DISCOUNT_RATE = 0.15;
const VIP_BASE_DISCOUNT_RATE = 0.1;
const REGULAR_ORDER_THRESHOLD = 5000;
const REGULAR_DISCOUNT_RATE = 0.05;
const SPRING_COUPON_RATE = 0.08;
const WELCOME_COUPON_MIN_TOTAL = 2000;
const WELCOME_COUPON_BONUS = 300;
const MAX_DISCOUNT_RATIO = 0.35;
const VAT_RATE = 0.2;
const CAPITAL_EXPRESS_FEE = 450;
const CAPITAL_STANDARD_FEE = 250;
const CAPITAL_FREE_THRESHOLD = 3000;
const REGION_EXPRESS_FEE = 850;
const REGION_STANDARD_FEE = 500;
const REGION_FREE_THRESHOLD = 5000;

/**
 * Проверяет массив товарных позиций заказа с помощью Guard Clauses.
 * @param {Array<{price: number, qty: number}>} items Список товаров
 */
function validateOrderItems(items) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('Список товаров не должен быть пустым');
  }
  for (const item of items) {
    if (!item || item.price <= 0 || item.qty <= 0) {
      throw new Error('Цена и количество товара должны быть положительными');
    }
  }
}

/**
 * Вычисляет базовую стоимость проверенных позиций заказа.
 * @param {Array<{price: number, qty: number}>} items Список товаров
 * @returns {number} Сумма заказа без скидок
 */
function calculateSubtotal(items) {
  validateOrderItems(items);
  return items.reduce((sum, item) => sum + item.price * item.qty, 0);
}

/**
 * Рассчитывает суммарную скидку с учётом статуса клиента, промокода и верхнего лимита.
 * @param {number} subtotal Базовая сумма заказа
 * @param {string} userType Тип клиента ('VIP' | 'REGULAR' | 'GUEST')
 * @param {string} coupon Код промокода
 * @returns {number} Размер скидки
 */
function calculateDiscount(subtotal, userType, coupon) {
  let discount = 0;

  if (userType === 'VIP') {
    const rate = subtotal > VIP_HIGH_ORDER_THRESHOLD
      ? VIP_HIGH_DISCOUNT_RATE
      : VIP_BASE_DISCOUNT_RATE;
    discount = subtotal * rate;
  } else if (userType === 'REGULAR' && subtotal > REGULAR_ORDER_THRESHOLD) {
    discount = subtotal * REGULAR_DISCOUNT_RATE;
  }

  if (coupon === 'SPRING20') {
    discount += subtotal * SPRING_COUPON_RATE;
  } else if (coupon === 'WELCOME' && subtotal > WELCOME_COUPON_MIN_TOTAL) {
    discount += WELCOME_COUPON_BONUS;
  }

  return Math.min(discount, subtotal * MAX_DISCOUNT_RATIO);
}

/**
 * Вычисляет стоимость доставки по региону и срочности.
 * @param {number} taxableAmount Сумма после применения скидки
 * @param {string} region Код региона доставки
 * @param {boolean} isExpress Признак экспресс-доставки
 * @returns {number} Стоимость доставки
 */
function calculateDeliveryFee(taxableAmount, region, isExpress) {
  const isCapital = region === 'MSK' || region === 'SPB';
  if (isExpress) {
    return isCapital ? CAPITAL_EXPRESS_FEE : REGION_EXPRESS_FEE;
  }
  const freeThreshold = isCapital ? CAPITAL_FREE_THRESHOLD : REGION_FREE_THRESHOLD;
  if (taxableAmount >= freeThreshold) {
    return 0;
  }
  return isCapital ? CAPITAL_STANDARD_FEE : REGION_STANDARD_FEE;
}

/**
 * Формирует итоговый расчёт заказа с налогами и доставкой.
 * @param {Array<{price: number, qty: number}>} items Список позиций заказа
 * @param {string} userType Статус клиента
 * @param {string} coupon Промокод
 * @param {string} region Код региона доставки
 * @param {boolean} isExpress Признак экспресс-доставки
 * @returns {{subtotal: number, discount: number, tax: number, delivery: number, finalTotal: number}}
 */
function calculateOrderSummary(items, userType, coupon, region, isExpress) {
  const subtotal = calculateSubtotal(items);
  const discount = calculateDiscount(subtotal, userType, coupon);
  const taxable = subtotal - discount;
  const tax = taxable * VAT_RATE;
  const delivery = calculateDeliveryFee(taxable, region, Boolean(isExpress));

  return {
    subtotal: Math.round(subtotal),
    discount: Math.round(discount),
    tax: Math.round(tax),
    delivery,
    finalTotal: Math.round(taxable + tax + delivery),
  };
}`,
    testScenarios: [
      {
        id: 'TC-01',
        title: 'Расчёт VIP-заказа с высоким чеком и экспресс-доставкой (MSK)',
        competency: 'ПК 2.4',
        category: 'Позитивный',
        inputDescription: 'items=[{price:6000,qty:2}], userType="VIP", coupon="", region="MSK", isExpress=true',
        expectedOutcome: 'Скидка 15% (1800), НДС 20% (2040), доставка 450, итог 12690',
        targetFunction: 'calculateOrderSummary',
        inputArgsJson: '[[{"price":6000,"qty":2}], "VIP", "", "MSK", true]',
        expectedField: 'finalTotal',
        expectedValue: 12690,
        isBuiltIn: true,
      },
      {
        id: 'TC-02',
        title: 'Обычный клиент с бесплатной региональной доставкой и купоном WELCOME',
        competency: 'ПК 2.4',
        category: 'Позитивный',
        inputDescription: 'items=[{price:3000,qty:2}], userType="REGULAR", coupon="WELCOME", region="NSK", isExpress=false',
        expectedOutcome: 'Скидка 5% + 300 = 600, база 5400 ≥ 5000 (доставка 0), итог 6480',
        targetFunction: 'calculateOrderSummary',
        inputArgsJson: '[[{"price":3000,"qty":2}], "REGULAR", "WELCOME", "NSK", false]',
        expectedField: 'finalTotal',
        expectedValue: 6480,
        isBuiltIn: true,
      },
      {
        id: 'TC-03',
        title: 'Ограничение максимальной суммарной скидки (потолок 35%)',
        competency: 'ПК 2.1',
        category: 'Граничные значения',
        inputDescription: 'items=[{price:12000,qty:1}], userType="VIP", coupon="SPRING20", region="SPB", isExpress=false',
        expectedOutcome: 'Скидка не превышает 35% (2760 при 23%), доставка 0, итог 11088',
        targetFunction: 'calculateOrderSummary',
        inputArgsJson: '[[{"price":12000,"qty":1}], "VIP", "SPRING20", "SPB", false]',
        expectedField: 'discount',
        expectedValue: 2760,
        isBuiltIn: true,
      },
      {
        id: 'TC-04',
        title: 'Граничный порог бесплатной доставки в столице (ровно 3000 ₽)',
        competency: 'ПК 2.4',
        category: 'Граничные значения',
        inputDescription: 'items=[{price:3000,qty:1}], userType="GUEST", coupon="", region="MSK", isExpress=false',
        expectedOutcome: 'Стоимость доставки равна 0 ₽ при сумме ровно 3000 ₽',
        targetFunction: 'calculateOrderSummary',
        inputArgsJson: '[[{"price":3000,"qty":1}], "GUEST", "", "MSK", false]',
        expectedField: 'delivery',
        expectedValue: 0,
        isBuiltIn: true,
      },
      {
        id: 'TC-05',
        title: 'Обработка пустой корзины (явное исключение вместо null)',
        competency: 'ПК 2.5',
        category: 'Обработка ошибок',
        inputDescription: 'items=[], userType="VIP", coupon="", region="MSK", isExpress=false',
        expectedOutcome: 'Оптимизированная версия выбрасывает контролируемую ошибку валидации',
        targetFunction: 'calculateOrderSummary',
        inputArgsJson: '[[], "VIP", "", "MSK", false]',
        expectThrow: true,
        isBuiltIn: true,
      },
      {
        id: 'TC-06',
        title: 'Отклонение некорректной товарной позиции с нулевой ценой',
        competency: 'ПК 2.5',
        category: 'Обработка ошибок',
        inputDescription: 'items=[{price:0,qty:2}], userType="REGULAR", coupon="", region="MSK", isExpress=false',
        expectedOutcome: 'Оптимизированная версия прерывает расчёт с понятным сообщением об ошибке',
        targetFunction: 'calculateOrderSummary',
        inputArgsJson: '[[{"price":0,"qty":2}], "REGULAR", "", "MSK", false]',
        expectThrow: true,
        isBuiltIn: true,
      },
    ],
  },
  {
    id: 'payment-validator',
    title: 'Сервис скоринга и проверки транзакций (PaymentValidator)',
    subtitle: 'Проверка лимитов платежей, расчёт комиссии и выявление подозрительных операций',
    entryFunction: 'evaluateTransaction',
    beforeCode: `function evaluateTransaction(amount, currency, accountAgeDays, dailyCount, country) {
  var fee = 0;
  var risk = 0;
  if (amount <= 0) {
    return { approved: false, reason: 'zero' };
  }
  if (currency == 'RUB') {
    if (amount > 150000) {
      risk = risk + 40;
      fee = amount * 0.025;
    } else {
      fee = amount * 0.015;
    }
  } else if (currency == 'USD' || currency == 'EUR') {
    if (amount > 2000) {
      risk = risk + 45;
      fee = amount * 0.03;
    } else {
      fee = amount * 0.02;
    }
  } else {
    return { approved: false, reason: 'currency' };
  }
  if (accountAgeDays < 7) {
    risk = risk + 35;
  } else if (accountAgeDays < 30) {
    risk = risk + 15;
  }
  if (dailyCount > 5) {
    risk = risk + 25;
  }
  if (country != 'RU' && country != 'KZ' && country != 'BY') {
    risk = risk + 20;
  }
  if (risk >= 70) {
    return { approved: false, riskScore: risk, fee: Math.round(fee) };
  }
  return { approved: true, riskScore: risk, fee: Math.round(fee) };
}`,
    afterCode: `const RUB_HIGH_AMOUNT = 150000;
const FX_HIGH_AMOUNT = 2000;
const RUB_HIGH_FEE_RATE = 0.025;
const RUB_BASE_FEE_RATE = 0.015;
const FX_HIGH_FEE_RATE = 0.03;
const FX_BASE_FEE_RATE = 0.02;
const HIGH_AMOUNT_RISK = 40;
const FX_HIGH_AMOUNT_RISK = 45;
const NEW_ACCOUNT_DAYS = 7;
const YOUNG_ACCOUNT_DAYS = 30;
const MAX_SAFE_DAILY_TX = 5;
const RISK_REJECTION_THRESHOLD = 70;
const TRUSTED_COUNTRIES = new Set(['RU', 'KZ', 'BY']);

/**
 * Рассчитывает комиссию и базовый риск по сумме и валюте платежа.
 * @param {number} amount Сумма транзакции
 * @param {string} currency Код валюты ('RUB' | 'USD' | 'EUR')
 * @returns {{fee: number, amountRisk: number}}
 */
function computeCurrencyFeeAndRisk(amount, currency) {
  if (currency === 'RUB') {
    const isHigh = amount > RUB_HIGH_AMOUNT;
    return {
      fee: amount * (isHigh ? RUB_HIGH_FEE_RATE : RUB_BASE_FEE_RATE),
      amountRisk: isHigh ? HIGH_AMOUNT_RISK : 0,
    };
  }
  if (currency === 'USD' || currency === 'EUR') {
    const isHigh = amount > FX_HIGH_AMOUNT;
    return {
      fee: amount * (isHigh ? FX_HIGH_FEE_RATE : FX_BASE_FEE_RATE),
      amountRisk: isHigh ? FX_HIGH_AMOUNT_RISK : 0,
    };
  }
  throw new Error('Неподдерживаемая валюта транзакции');
}

/**
 * Вычисляет поведенческий риск-балл на основе возраста счёта, частоты и юрисдикции.
 * @param {number} accountAgeDays Возраст аккаунта в днях
 * @param {number} dailyCount Количество операций за сутки
 * @param {string} country Код страны (ISO-2)
 * @returns {number} Суммарный балл поведенческого риска
 */
function computeBehaviorRisk(accountAgeDays, dailyCount, country) {
  let risk = 0;
  if (accountAgeDays < NEW_ACCOUNT_DAYS) {
    risk += 35;
  } else if (accountAgeDays < YOUNG_ACCOUNT_DAYS) {
    risk += 15;
  }
  if (dailyCount > MAX_SAFE_DAILY_TX) {
    risk += 25;
  }
  if (!TRUSTED_COUNTRIES.has(country)) {
    risk += 20;
  }
  return risk;
}

/**
 * Проводит комплексную оценку транзакции и возвращает решение об одобрении.
 * @param {number} amount Сумма платежа
 * @param {string} currency Валюта
 * @param {number} accountAgeDays Возраст аккаунта
 * @param {number} dailyCount Число транзакций за день
 * @param {string} country Страна инициатора
 * @returns {{approved: boolean, riskScore: number, fee: number}}
 */
function evaluateTransaction(amount, currency, accountAgeDays, dailyCount, country) {
  if (typeof amount !== 'number' || amount <= 0) {
    throw new Error('Сумма транзакции должна быть положительным числом');
  }
  const { fee, amountRisk } = computeCurrencyFeeAndRisk(amount, currency);
  const behaviorRisk = computeBehaviorRisk(accountAgeDays, dailyCount, country);
  const riskScore = amountRisk + behaviorRisk;

  return {
    approved: riskScore < RISK_REJECTION_THRESHOLD,
    riskScore,
    fee: Math.round(fee),
  };
}`,
    testScenarios: [
      {
        id: 'TC-01',
        title: 'Одобрение стандартного платежа в RUB от проверенного аккаунта',
        competency: 'ПК 2.4',
        category: 'Позитивный',
        inputDescription: 'amount=10000, currency="RUB", accountAgeDays=90, dailyCount=1, country="RU"',
        expectedOutcome: 'approved=true, riskScore=0, fee=150',
        targetFunction: 'evaluateTransaction',
        inputArgsJson: '[10000, "RUB", 90, 1, "RU"]',
        expectedField: 'approved',
        expectedValue: true,
        isBuiltIn: true,
      },
      {
        id: 'TC-02',
        title: 'Блокировка высокорискового платежа нового аккаунта (> 70 баллов)',
        competency: 'ПК 2.4',
        category: 'Граничные значения',
        inputDescription: 'amount=200000, currency="RUB", accountAgeDays=3, dailyCount=2, country="RU"',
        expectedOutcome: 'riskScore=75 ≥ 70, транзакция отклоняется (approved=false)',
        targetFunction: 'evaluateTransaction',
        inputArgsJson: '[200000, "RUB", 3, 2, "RU"]',
        expectedField: 'approved',
        expectedValue: false,
        isBuiltIn: true,
      },
      {
        id: 'TC-03',
        title: 'Проверка неподдерживаемой валюты (выброс контролируемого исключения)',
        competency: 'ПК 2.5',
        category: 'Обработка ошибок',
        inputDescription: 'amount=500, currency="GBP", accountAgeDays=60, dailyCount=1, country="RU"',
        expectedOutcome: 'Оптимизированный модуль выбрасывает ошибку валидации валюты',
        targetFunction: 'evaluateTransaction',
        inputArgsJson: '[500, "GBP", 60, 1, "RU"]',
        expectThrow: true,
        isBuiltIn: true,
      },
      {
        id: 'TC-04',
        title: 'Отрицательная сумма транзакции вызывает ошибку валидации',
        competency: 'ПК 2.5',
        category: 'Обработка ошибок',
        inputDescription: 'amount=-100, currency="USD", accountAgeDays=40, dailyCount=1, country="KZ"',
        expectedOutcome: 'Контролируемое исключение при сумме ≤ 0',
        targetFunction: 'evaluateTransaction',
        inputArgsJson: '[-100, "USD", 40, 1, "KZ"]',
        expectThrow: true,
        isBuiltIn: true,
      },
    ],
  },
];
