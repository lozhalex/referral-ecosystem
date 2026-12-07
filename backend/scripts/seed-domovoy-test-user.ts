import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  console.log('🚀 Начинаем создание тестового пользователя и данных...');

  // 1. Хеширование пароля
  const passwordHash = await bcrypt.hash('051078', 10);
  console.log('✅ Пароль захеширован');

  // 2. Поиск реферера
  const referrer = await prisma.user.findUnique({
    where: { phone: '+79274914120' }
  });

  if (!referrer) {
    throw new Error('❌ Реферер +79274914120 не найден в БД');
  }
  console.log(`✅ Реферер найден: ID ${referrer.id}`);

  // 3. Создание пользователя
  const user = await prisma.user.create({
    data: {
      phone: '+79274001397',
      passwordHash,
      role: 'user',
      rcbTariff: 'smart',
      referredById: referrer.id
    }
  });
  console.log(`✅ Пользователь создан: ID ${user.id}`);

  // 4. Создание квартиры
  const apartment = await prisma.apartment.create({
    data: {
      userId: user.id,
      comment: 'Габ 10-119',
      billingDay: 20
    }
  });
  console.log(`✅ Квартира создана: ID ${apartment.id}`);

  // 5. Создание счётчиков
  const meters = await Promise.all([
    prisma.meter.create({
      data: {
        userId: user.id,
        apartmentId: apartment.id,
        type: 'HWS',
        tariffType: 'SINGLE',
        comment: '',
        serialNumber: '42871364',
        initialReading: 466.163
      }
    }),
    prisma.meter.create({
      data: {
        userId: user.id,
        apartmentId: apartment.id,
        type: 'GWS',
        tariffType: 'SINGLE',
        comment: '',
        serialNumber: '0093053',
        initialReading: 332.315
      }
    }),
    prisma.meter.create({
      data: {
        userId: user.id,
        apartmentId: apartment.id,
        type: 'ELECTRICITY',
        tariffType: 'TWO_TARIFF',
        comment: '',
        serialNumber: '06771939',
        initialReading: 11441.25
      }
    }),
    prisma.meter.create({
      data: {
        userId: user.id,
        apartmentId: apartment.id,
        type: 'GAS',
        tariffType: 'SINGLE',
        comment: '',
        serialNumber: '00835754',
        initialReading: 591.126
      }
    }),
    prisma.meter.create({
      data: {
        userId: user.id,
        apartmentId: apartment.id,
        type: 'DRINKING_WATER',
        tariffType: 'SINGLE',
        comment: '',
        serialNumber: 'С5300052',
        initialReading: 7.351
      }
    })
  ]);
  console.log(`✅ Создано 5 счётчиков`);

  const [hwsMeter, gwsMeter, elecMeter, gasMeter, waterMeter] = meters;

  // 6. Внесение показаний

  // Холодная вода (HWS)
  const hwsReadings = [
    { periodKey: '2016-09', prevT1: 0, t1: 466.163 },
    { periodKey: '2017-02', prevT1: 466.163, t1: 466.163 },
    { periodKey: '2017-03', prevT1: 466.163, t1: 472.337 },
    { periodKey: '2017-06', prevT1: 472.337, t1: 550.972 },
    { periodKey: '2017-09', prevT1: 550.972, t1: 552.845 },
    { periodKey: '2017-11', prevT1: 552.845, t1: 588.357 },
    { periodKey: '2018-01', prevT1: 588.357, t1: 603.429 },
    { periodKey: '2018-04', prevT1: 603.429, t1: 630.399 },
    { periodKey: '2018-09', prevT1: 630.399, t1: 652.519 },
    { periodKey: '2019-02', prevT1: 652.519, t1: 665.315 },
    { periodKey: '2019-09', prevT1: 665.315, t1: 722.005 },
    { periodKey: '2019-12', prevT1: 722.005, t1: 794.400 },
    { periodKey: '2020-08', prevT1: 794.400, t1: 748.860 },
    { periodKey: '2026-07', prevT1: 748.860, t1: 447.700 },
    { periodKey: '2026-10', prevT1: 447.700, t1: 459.207 },
    { periodKey: '2026-11', prevT1: 459.207, t1: 465.060 }
  ];

  for (const reading of hwsReadings) {
    await prisma.meterReading.create({
      data: {
        meterId: hwsMeter.id,
        ...reading,
        status: 'confirmed'
      }
    });
  }
  console.log(`✅ Внесено ${hwsReadings.length} показаний холодной воды`);

  // Горячая вода (GWS)
  const gwsReadings = [
    { periodKey: '2016-09', prevT1: 0, t1: 332.315 },
    { periodKey: '2017-02', prevT1: 332.315, t1: 362.097 },
    { periodKey: '2017-03', prevT1: 362.097, t1: 382.551 },
    { periodKey: '2017-06', prevT1: 382.551, t1: 384.926 },
    { periodKey: '2017-09', prevT1: 384.926, t1: 388.121 },
    { periodKey: '2017-11', prevT1: 388.121, t1: 404.387 },
    { periodKey: '2018-01', prevT1: 404.387, t1: 414.323 },
    { periodKey: '2018-04', prevT1: 414.323, t1: 437.034 },
    { periodKey: '2018-09', prevT1: 437.034, t1: 455.718 },
    { periodKey: '2019-02', prevT1: 455.718, t1: 490.927 },
    { periodKey: '2019-09', prevT1: 490.927, t1: 524.101 },
    { periodKey: '2019-12', prevT1: 524.101, t1: 544.168 },
    { periodKey: '2020-08', prevT1: 544.168, t1: 601.321 },
    { periodKey: '2026-07', prevT1: 601.321, t1: 374.900 },
    { periodKey: '2026-10', prevT1: 374.900, t1: 982.960 },
    { periodKey: '2026-11', prevT1: 982.960, t1: 988.704 }
  ];

  for (const reading of gwsReadings) {
    await prisma.meterReading.create({
      data: {
        meterId: gwsMeter.id,
        ...reading,
        status: 'confirmed'
      }
    });
  }
  console.log(`✅ Внесено ${gwsReadings.length} показаний горячей воды`);

  // Электрика (ELECTRICITY, двухтарифный)
  const elecReadings = [
    { periodKey: '2016-09', prevT1: 0, t1: 11441.25, prevT2: 0, t2: 4064.52 },
    { periodKey: '2017-02', prevT1: 11441.25, t1: 12539.82, prevT2: 4064.52, t2: 4591.06 },
    { periodKey: '2017-03', prevT1: 12539.82, t1: 13111.36, prevT2: 4591.06, t2: 4603.05 },
    { periodKey: '2017-06', prevT1: 13111.36, t1: 13337.32, prevT2: 4603.05, t2: 4698.86 },
    { periodKey: '2017-09', prevT1: 13337.32, t1: 13494.04, prevT2: 4698.86, t2: 4955.11 },
    { periodKey: '2017-11', prevT1: 13494.04, t1: 13949.50, prevT2: 4955.11, t2: 5143.95 },
    { periodKey: '2018-01', prevT1: 13949.50, t1: 14189.69, prevT2: 5143.95, t2: 5248.94 },
    { periodKey: '2018-04', prevT1: 14189.69, t1: 14579.39, prevT2: 5248.94, t2: 5406.44 },
    { periodKey: '2018-09', prevT1: 14579.39, t1: 15232.46, prevT2: 5406.44, t2: 5619.00 },
    { periodKey: '2019-02', prevT1: 15232.46, t1: 15912.07, prevT2: 5619.00, t2: 5794.80 },
    { periodKey: '2019-09', prevT1: 15912.07, t1: 16926.44, prevT2: 5794.80, t2: 6232.81 },
    { periodKey: '2019-12', prevT1: 16926.44, t1: 17139.30, prevT2: 6232.81, t2: 6479.84 },
    { periodKey: '2020-08', prevT1: 17139.30, t1: 18223.73, prevT2: 6479.84, t2: 6910.43 },
    { periodKey: '2026-07', prevT1: 18223.73, t1: 25117.00, prevT2: 6910.43, t2: 10113.00 },
    { periodKey: '2026-10', prevT1: 25117.00, t1: 25341.00, prevT2: 10113.00, t2: 10223.00 },
    { periodKey: '2026-11', prevT1: 25341.00, t1: 25524.00, prevT2: 10223.00, t2: 10285.00 }
  ];

  for (const reading of elecReadings) {
    await prisma.meterReading.create({
      data: {
        meterId: elecMeter.id,
        ...reading,
        status: 'confirmed'
      }
    });
  }
  console.log(`✅ Внесено ${elecReadings.length} показаний электрики`);

  // Газ (GAS)
  const gasReadings = [
    { periodKey: '2016-09', prevT1: 0, t1: 591.126 },
    { periodKey: '2017-02', prevT1: 591.126, t1: 664.665 },
    { periodKey: '2017-03', prevT1: 664.665, t1: 684.352 },
    { periodKey: '2017-06', prevT1: 684.352, t1: 693.782 },
    { periodKey: '2017-09', prevT1: 693.782, t1: 700.096 },
    { periodKey: '2017-11', prevT1: 700.096, t1: 730.419 },
    { periodKey: '2018-01', prevT1: 730.419, t1: 752.380 },
    { periodKey: '2018-04', prevT1: 752.380, t1: 798.323 },
    { periodKey: '2018-09', prevT1: 798.323, t1: 832.545 },
    { periodKey: '2019-02', prevT1: 832.545, t1: 883.213 },
    { periodKey: '2019-09', prevT1: 883.213, t1: 942.885 },
    { periodKey: '2019-12', prevT1: 942.885, t1: 979.862 },
    { periodKey: '2020-08', prevT1: 979.862, t1: 1082.300 },
    { periodKey: '2026-07', prevT1: 1082.300, t1: 1666.368 },
    { periodKey: '2026-10', prevT1: 1666.368, t1: 1684.249 },
    { periodKey: '2026-11', prevT1: 1684.249, t1: 1685.892 }
  ];

  for (const reading of gasReadings) {
    await prisma.meterReading.create({
      data: {
        meterId: gasMeter.id,
        ...reading,
        status: 'confirmed'
      }
    });
  }
  console.log(`✅ Внесено ${gasReadings.length} показаний газа`);

  // Питьевая вода (DRINKING_WATER)
  const waterReadings = [
    { periodKey: '2016-09', prevT1: 0, t1: 7.351 },
    { periodKey: '2017-02', prevT1: 7.351, t1: 9.392 },
    { periodKey: '2017-03', prevT1: 9.392, t1: 10.052 },
    { periodKey: '2017-06', prevT1: 10.052, t1: 10.289 },
    { periodKey: '2017-09', prevT1: 10.289, t1: 10.501 },
    { periodKey: '2017-11', prevT1: 10.501, t1: 11.339 },
    { periodKey: '2018-01', prevT1: 11.339, t1: 11.772 },
    { periodKey: '2018-04', prevT1: 11.772, t1: 12.630 },
    { periodKey: '2018-09', prevT1: 12.630, t1: 13.531 },
    { periodKey: '2019-02', prevT1: 13.531, t1: 14.559 },
    { periodKey: '2019-09', prevT1: 14.559, t1: 15.857 },
    { periodKey: '2019-12', prevT1: 15.857, t1: 16.477 },
    { periodKey: '2020-08', prevT1: 16.477, t1: 18.187 },
    { periodKey: '2026-07', prevT1: 18.187, t1: 28.511 },
    { periodKey: '2026-10', prevT1: 28.511, t1: 28.853 },
    { periodKey: '2026-11', prevT1: 28.853, t1: 29.074 }
  ];

  for (const reading of waterReadings) {
    await prisma.meterReading.create({
      data: {
        meterId: waterMeter.id,
        ...reading,
        status: 'confirmed'
      }
    });
  }
  console.log(`✅ Внесено ${waterReadings.length} показаний питьевой воды`);

  console.log('\n🎉 Готово! Все данные успешно внесены в БД.');
  console.log('\n📊 Сводка:');
  console.log(`   Пользователь: +79274001397 (ID: ${user.id})`);
  console.log(`   Пароль: 051078`);
  console.log(`   Тариф: СМАРТ`);
  console.log(`   Реферер: +79274914120 (ID: ${referrer.id})`);
  console.log(`   Квартира: Габ 10-119 (ID: ${apartment.id})`);
  console.log(`   Счётчиков: 5`);
  console.log(`   Показаний: ${hwsReadings.length + gwsReadings.length + elecReadings.length + gasReadings.length + waterReadings.length}`);
}

main()
  .catch((error) => {
    console.error('❌ Ошибка:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });