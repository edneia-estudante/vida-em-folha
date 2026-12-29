import test from 'node:test';
import assert from 'node:assert/strict';
import {
  initialData,
  occurrences,
  budget,
  budgetCategoryDetails,
  goalProgress,
  goalWeek,
  createGoalTasks,
  saveGoalSteps,
  forDay,
  validRepeatUntil,
  WELLBEING_SCALES,
  WELLBEING_VERSION,
  wellbeingScore,
  wellbeingLabel,
  activityGroup,
  activityDisplayTitle,
} from '../public/domain.js';
const activity = (extra) => ({
  id: 'a',
  title: 'Teste',
  date: '2026-01-31',
  repeat: 'none',
  type: 'task',
  completed: {},
  postponed: {},
  ...extra,
});

test('a escala de saúde preserva cada resposta, inclusive alternativas com a mesma nota', () => {
  const expected = {
    mood: [
      ['Triste', 'Nervosa'],
      ['Agitado(a)', 'Preguiçoso(a)'],
      ['Ansioso(a)', 'Desanimado(a)'],
      ['Tranquilo(a)'],
      ['Alegre'],
    ],
    energy: [
      ['Muito baixa', 'Muito ativa'],
      ['Ativa', 'Baixa'],
      ['Um pouco baixa', 'Um pouco ativa'],
      ['Equilibrada'],
      ['Animada'],
    ],
    sleepQuality: [
      ['Custei para dormir', 'Acordei 3h e não dormi mais'],
      ['Acordei cansado(a)', 'Acordei mais de 3 vezes à noite'],
      ['Dormi muito, mas me sinto cansada', 'Dormi pouco e me sinto cansada'],
      ['Dormi pouco, mas me sinto descansada', 'Dormi muito, e me sinto descansada'],
      ['Reparador'],
    ],
    speed: [
      ['Muito acelerada', 'Muito lenta'],
      [],
      ['Um pouco mais lenta', 'Um pouco mais acelerada'],
      [],
      ['Normal'],
    ],
    content: [
      ['Catastróficos'],
      ['Negativos'],
      ['Um pouco negativos'],
      ['Um pouco positivos'],
      ['Positivos'],
    ],
  };
  assert.deepEqual(
    WELLBEING_SCALES.map((s) => s.key),
    Object.keys(expected),
  );
  for (const { key, choices } of WELLBEING_SCALES) {
    assert.deepEqual(choices, expected[key]);
    choices.forEach((group, i) => {
      for (const label of group) {
        const log = { scaleVersion: WELLBEING_VERSION, [key]: label };
        assert.equal(wellbeingScore(log, key), i + 1);
        assert.equal(wellbeingLabel(log, key), label);
      }
    });
    for (const invalid of ['', 2, 4, undefined, 'Outra']) {
      const log = { scaleVersion: WELLBEING_VERSION, [key]: invalid };
      assert.equal(wellbeingScore(log, key), null);
      assert.equal(wellbeingLabel(log, key), 'Não informado');
    }
  }
});

test('as versões anteriores preservam as respostas e a pontuação original', () => {
  const labels = {
    mood: ['Triste', 'Ansioso(a)', 'Agitado(a)', 'Tranquilo(a)', 'Alegre'],
    energy: ['Muito baixa', 'Muito ativa', 'Baixa', 'Ativa', 'Equilibrada'],
    sleepQuality: ['Insônia', 'Acordei cansado(a)', 'Muitos despertares', 'Regular', 'Reparador'],
    speed: [
      'Muito acelerada',
      'Muito lenta',
      'Um pouco mais lenta',
      'Um pouco mais acelerada',
      'Normal',
    ],
    content: [
      'Catastróficos',
      'Negativos',
      'Um pouco negativos',
      'Um pouco positivos',
      'Positivos',
    ],
  };
  for (const [key, choices] of Object.entries(labels))
    choices.forEach((label, i) => {
      const log = {
        scaleVersion: 2,
        [key]: ['mood', 'sleepQuality'].includes(key) ? i + 1 : label,
      };
      assert.equal(wellbeingScore(log, key), i + 1);
      assert.equal(wellbeingLabel(log, key), label);
    });
  const old = { mood: 3, sleepQuality: 3, energy: 'normal' };
  assert.equal(wellbeingLabel(old, 'mood'), 'Tranquilo(a)');
  assert.equal(wellbeingLabel(old, 'sleepQuality'), 'Regular');
  assert.equal(wellbeingScore(old, 'mood'), null);
  assert.equal(wellbeingScore({ scaleVersion: 2, mood: 6 }, 'mood'), null);
  assert.equal(wellbeingScore({ scaleVersion: 2, energy: '' }, 'energy'), null);
});

test('etapas usam grupo Metas e nome atualizado da meta sem perder pagamentos da reserva', () => {
  const d = initialData();
  d.goals = [{ id: 'g', title: 'Minha reserva' }];
  for (const type of ['task', 'study', 'payment']) {
    const a = activity({ goalId: 'g', type, title: 'Primeiro depósito' });
    assert.equal(activityGroup(a), 'goal');
    assert.equal(activityDisplayTitle(a, d.goals), 'Minha reserva · etapa Primeiro depósito');
  }
  const a = activity({
    goalId: 'g',
    type: 'payment',
    category: 'b9',
    amount: 10000,
    completed: { '2026-01-31': true },
  });
  d.activities = [a];
  d.goals[0].title = 'Viagem';
  assert.equal(activityDisplayTitle(a, d.goals), 'Viagem · etapa Teste');
  assert.equal(budget(d, '2026-01').expense, 10000);
  assert.equal(budget(d, '2026-01').reserve, 10000);
  assert.equal(activityGroup(activity({})), 'task');
  assert.equal(activityDisplayTitle(activity({}), d.goals), 'Teste');
});

test('detalhe por categoria inclui pagos e abertos no mês com recorrências e adiamentos', () => {
  const data = initialData();
  const payment = (extra) => activity({ type: 'payment', category: 'b0', ...extra });
  data.activities = [
    payment({ id: 'condominio', date: '2026-11-10', amount: 100000 }),
    payment({
      id: 'internet',
      date: '2026-11-05',
      amount: 20000,
      repeat: 'monthly',
      repeatUntil: '2026-12-05',
      completed: { '2026-11-05': true },
    }),
    payment({
      id: 'proximo-mes',
      date: '2026-11-30',
      amount: 30000,
      postponed: { '2026-11-30': '2026-12-02' },
    }),
    payment({
      id: 'adiado',
      date: '2026-10-31',
      amount: 5000,
      postponed: { '2026-10-31': '2026-11-02' },
    }),
    payment({ id: 'alimentacao', date: '2026-11-10', amount: 77000, category: 'b1' }),
    activity({
      id: 'recebimento',
      type: 'income',
      category: 'b0',
      date: '2026-11-10',
      amount: 500000,
    }),
  ];
  const november = budgetCategoryDetails(data, '2026-11', 'b0');
  assert.deepEqual(
    november.rows.map((row) => row.id),
    ['adiado', 'internet', 'condominio'],
  );
  assert.equal(november.total, 125000);
  assert.equal(november.paid, 20000);
  assert.equal(november.unpaid, 105000);
  const december = budgetCategoryDetails(data, '2026-12', 'b0');
  assert.deepEqual(
    december.rows.map((row) => row.id),
    ['proximo-mes', 'internet'],
  );
  assert.equal(december.total, 50000);
  assert.equal(december.paid, 0);
});

test('detalhe atende categorias personalizadas vazias e lançamentos sem categoria', () => {
  const data = initialData();
  data.categories.push({ id: 'custom', name: 'Casa de campo', kind: 'budget' });
  assert.equal(budgetCategoryDetails(data, '2026-11', 'custom').rows.length, 0);
  data.activities = [
    activity({ type: 'payment', date: '2026-11-05', category: 'removed', amount: 15000 }),
  ];
  const detail = budgetCategoryDetails(data, '2026-11', '');
  assert.equal(detail.category.name, 'Sem categoria');
  assert.equal(detail.rows.length, 1);
  assert.equal(detail.unpaid, 15000);
  assert.equal(budgetCategoryDetails(data, '2026-11', 'unknown'), null);
});
test('repetição mensal preserva fim de mês e funciona em fevereiro', () => {
  const a = activity({ repeat: 'monthly' });
  assert.deepEqual(
    occurrences(a, '2026-01-01', '2026-03-31').map((o) => o.day),
    ['2026-01-31', '2026-02-28', '2026-03-31'],
  );
});
test('repetição semanal respeita início e dia da semana', () => {
  const a = activity({ repeat: 'weekly' });
  assert.deepEqual(
    occurrences(a, '2026-01-01', '2026-02-15').map((o) => o.day),
    ['2026-01-31', '2026-02-07', '2026-02-14'],
  );
});
test('adiar altera apenas a ocorrência e mantém sua identidade ao concluir', () => {
  const a = activity({
    repeat: 'daily',
    postponed: { '2026-01-31': '2026-02-02' },
    completed: { '2026-01-31': true },
  });
  const o = occurrences(a, '2026-01-31', '2026-02-02');
  assert.equal(o.length, 3);
  assert.equal(o.filter((r) => r.day === '2026-01-31').length, 0);
  assert.equal(o.find((r) => r.origin === '2026-01-31').done, true);
  assert.equal(o.filter((r) => r.day === '2026-02-02').length, 2);
});
test('reserva considera somente pagamentos guardados confirmados', () => {
  const d = initialData();
  d.activities = [
    activity({
      type: 'payment',
      category: 'b9',
      amount: 10000,
      repeat: 'monthly',
      completed: { '2026-01-31': true, '2026-02-28': false },
    }),
    activity({
      id: 'b',
      type: 'payment',
      category: 'b0',
      amount: 5000,
      completed: { '2026-01-31': true },
    }),
    activity({ id: 'c', type: 'income', amount: 50000 }),
  ];
  const b = budget(d, '2026-01');
  assert.equal(b.reserve, 10000);
  assert.equal(b.expense, 15000);
  assert.equal(b.income, 50000);
  assert.equal(b.paid, 15000);
  d.activities[0].completed['2026-01-31'] = false;
  assert.equal(budget(d, '2026-01').reserve, 0);
});
test('metas sem data ficam fora da agenda até a seleção no planejamento', () => {
  const d = initialData();
  d.goals = [
    { id: 'a', title: 'Desenhar', category: 'g0' },
    { id: 'b', title: 'Estudar', category: 'g1' },
    { id: 'c', title: 'Viajar', category: 'g3' },
  ];
  const date = '2026-12-28';
  assert.deepEqual(forDay(d, date), []);
  assert.equal(goalProgress(d, 'a').total, 0);
  createGoalTasks(d, [
    { goalId: 'a', title: 'Desenhar', date, time: '10:00' },
    { goalId: 'b', title: 'Ler', date: '2027-01-03' },
  ]);
  const week = goalWeek(d, '2027-01-03');
  assert.equal(week.start, date);
  assert.equal(week.days[6], '2027-01-03');
  assert.deepEqual(
    week.tasks.map((a) => a.title),
    ['Desenhar', 'Ler'],
  );
  assert.equal(forDay(d, date)[0].time, '10:00');
  assert.equal(activityDisplayTitle(week.tasks[0], d.goals), 'Desenhar');
  assert.deepEqual(goalWeek(d, '2027-01-04').tasks, []);
  assert.equal(d.goals.length, 3);
  assert.equal(goalProgress(d, 'c').total, 0);
  assert.equal(budget(d, '2026-12').expense, 0);
});

test('quadro acompanha adiamento entre semanas e conclusão da mesma tarefa na agenda', () => {
  const d = initialData();
  d.activities = [
    activity({ goalId: 'g', inProgress: true, postponed: { '2026-01-31': '2026-02-02' } }),
  ];
  assert.equal(goalWeek(d, '2026-02-01').tasks.length, 0);
  const [task] = goalWeek(d, '2026-02-02').tasks;
  assert.equal(task.day, '2026-02-02');
  assert.equal(task.inProgress, true);
  d.activities[0].completed = { [task.origin]: true };
  assert.equal(goalWeek(d, '2026-02-02').tasks[0].done, true);
  assert.equal(goalProgress(d, 'g').done, 1);
});

test('planejamento valida o lote inteiro antes de agendar e preserva a reserva', () => {
  const d = initialData();
  d.goals = [{ id: 'g', title: 'Reserva', category: 'g3' }];
  const entry = { goalId: 'g', title: 'Guardar', date: '2026-12-28', amount: 5000 };
  assert.throws(() => createGoalTasks(d, []), /Selecione/);
  assert.throws(() => createGoalTasks(d, [entry, { ...entry, amount: 0 }]), /valor/);
  assert.throws(() => createGoalTasks(d, [{ ...entry, date: '' }]), /data/);
  assert.equal(d.activities.length, 0);
  createGoalTasks(d, [entry]);
  assert.equal(budget(d, '2026-12').expense, 5000);
  assert.equal(budget(d, '2026-12').reserve, 0);
  d.activities[0].completed[entry.date] = true;
  assert.equal(budget(d, '2026-12').reserve, 5000);
});

test('etapas sem data podem ser agendadas em lote sem duplicar o progresso', () => {
  const d = initialData();
  const goal = { id: 'g', title: 'Oficina', category: 'g0' };
  d.goals.push(goal);
  saveGoalSteps(d, goal, [{ title: 'Planejar' }, { title: 'Escrever' }, { title: 'Revisar' }]);
  const monday = '2026-12-14';
  assert.equal(goalProgress(d, goal.id).total, 3);
  assert.deepEqual(goalWeek(d, monday).tasks, []);
  assert.equal(d.activities.length, 0);
  const [first, second, third] = goal.unscheduled;
  const entries = [first, second].map((step, i) => ({
    goalId: goal.id,
    stepId: step.id,
    title: step.title,
    date: i ? '2026-12-16' : monday,
  }));
  assert.throws(() => createGoalTasks(d, [entries[0], entries[0]]), /indisponível/);
  assert.equal(goal.unscheduled.length, 3);
  createGoalTasks(d, entries);
  assert.deepEqual(goal.unscheduled, [third]);
  assert.deepEqual(
    goalWeek(d, monday).tasks.map((a) => a.id),
    [first.id, second.id],
  );
  assert.throws(() => createGoalTasks(d, entries), /indisponível/);
  d.activities[0].completed[monday] = true;
  const progress = goalProgress(d, goal.id);
  assert.equal(progress.total, 3);
  assert.equal(progress.done, 1);
  assert.equal(progress.unscheduled.length, 1);
});
test('editar etapas sem data preserva tarefas existentes e aceita datas opcionais', () => {
  const d = initialData();
  const goal = { id: 'g', title: 'Curso', category: 'g1' };
  d.goals.push(goal);
  const date = '2026-12-15';
  saveGoalSteps(d, goal, [{ title: 'Aula', date }, { title: 'Anotar' }, { title: 'Teste' }]);
  const first = structuredClone(d.activities[0]);
  const [a, b] = goal.unscheduled;
  saveGoalSteps(d, goal, [
    { stepId: a.id, title: 'Anotar dúvidas', date },
    { stepId: b.id, title: 'Prova' },
  ]);
  assert.deepEqual(d.activities[0], first);
  assert.equal(d.activities[1].id, a.id);
  assert.equal(goal.unscheduled[0].title, 'Prova');
  assert.equal(goal.unscheduled[0].id, b.id);
  saveGoalSteps(d, goal, []);
  assert.equal(goalProgress(d, goal.id).total, 2);
});
test('etapa de economia só entra no orçamento ao receber data e valor', () => {
  const d = initialData();
  const goal = { id: 'g', title: 'Viagem', category: 'g3' };
  d.goals.push(goal);
  saveGoalSteps(d, goal, [{ title: 'Passagens' }, { title: 'Hotel', amount: 40000 }]);
  assert.equal(budget(d, '2026-12').expense, 0);
  const entry = {
    goalId: 'g',
    stepId: goal.unscheduled[0].id,
    title: 'Passagens',
    date: '2026-12-14',
  };
  assert.throws(() => createGoalTasks(d, [entry]), /valor/);
  assert.equal(goal.unscheduled.length, 2);
  createGoalTasks(d, [{ ...entry, amount: 15000 }]);
  assert.equal(budget(d, '2026-12').expense, 15000);
  assert.equal(goal.unscheduled[0].amount, 40000);
});
test('desempenho de meta distingue conclusão e adiamento', () => {
  const d = initialData();
  d.activities = [
    activity({ goalId: 'g', completed: { '2026-01-31': true } }),
    activity({ id: 'b', goalId: 'g', postponed: { '2026-01-31': '2026-02-01' } }),
  ];
  const p = goalProgress(d, 'g');
  assert.equal(p.total, 2);
  assert.equal(p.done, 1);
  assert.equal(p.postponed, 1);
});

test('mensalidade termina na data inclusiva escolhida, também no orçamento', () => {
  const a = activity({
    title: 'Faculdade metropolitana',
    type: 'payment',
    amount: 50000,
    date: '2026-12-10',
    repeat: 'monthly',
    repeatUntil: '2027-10-10',
  });
  const dates = occurrences(a, '2026-12-01', '2027-12-31').map((o) => o.day);
  assert.equal(dates.length, 11);
  assert.equal(dates[0], '2026-12-10');
  assert.equal(dates.at(-1), '2027-10-10');
  const d = initialData();
  d.activities = [a];
  assert.equal(budget(d, '2027-10').expense, 50000);
  assert.equal(budget(d, '2027-11').expense, 0);
});

test('prazo limita repetições diárias, semanais e no fim do mês', () => {
  for (const [repeat, repeatUntil, expected] of [
    ['daily', '2026-02-02', ['2026-01-31', '2026-02-01', '2026-02-02']],
    ['weekly', '2026-02-07', ['2026-01-31', '2026-02-07']],
    ['monthly', '2026-02-28', ['2026-01-31', '2026-02-28']],
    ['daily', '2026-01-31', ['2026-01-31']],
  ])
    assert.deepEqual(
      occurrences(activity({ repeat, repeatUntil }), '2026-01-01', '2026-03-31').map((o) => o.day),
      expected,
    );
  assert.equal(validRepeatUntil(activity({ repeat: 'monthly', repeatUntil: '2026-01-30' })), false);
  assert.equal(validRepeatUntil(activity({ repeat: 'monthly', repeatUntil: '2026-02-30' })), false);
  assert.equal(validRepeatUntil(activity({ repeatUntil: '2026-02-01' })), false);
  assert.equal(validRepeatUntil(activity({ repeat: 'daily' })), true);
});

test('adiamento após o prazo mantém só ocorrências originalmente válidas', () => {
  const a = activity({
    repeat: 'monthly',
    repeatUntil: '2026-02-28',
    postponed: { '2026-02-28': '2026-03-05', '2026-03-31': '2026-03-06' },
  });
  assert.deepEqual(
    occurrences(a, '2026-03-01', '2026-03-31').map((o) => [o.origin, o.day]),
    [['2026-02-28', '2026-03-05']],
  );
});

test('saldo anterior acumula apenas valores confirmados e atravessa meses vazios', () => {
  const d = initialData();
  d.activities = [
    activity({ id: 'income', type: 'income', amount: 200000, completed: { '2026-01-31': true } }),
    activity({ type: 'payment', amount: 70000, completed: { '2026-01-31': true } }),
    activity({ id: 'unpaid', type: 'payment', amount: 900000 }),
    activity({
      id: 'current',
      type: 'payment',
      date: '2026-02-10',
      amount: 20000,
      completed: { '2026-02-10': true },
    }),
  ];
  const b = budget(d, '2026-02');
  assert.equal(b.opening, 130000);
  assert.equal(b.balance, 110000);
  assert.equal(b.projected, 110000);
  assert.equal(budget(d, '2026-04').opening, 110000);
  d.budgetOpeningBalances = { '2026-02': -10000 };
  assert.equal(budget(d, '2026-02').opening, -10000);
  assert.equal(budget(d, '2026-03').opening, -30000);
  d.budgetOpeningBalances['2026-03'] = 5000;
  assert.equal(budget(d, '2026-04').opening, 5000);
  delete d.budgetOpeningBalances['2026-03'];
  assert.equal(budget(d, '2026-04').opening, -30000);
});

test('saldo contabiliza pagamento adiado uma única vez no mês de destino', () => {
  const d = initialData();
  d.activities = [
    activity({
      type: 'payment',
      amount: 10000,
      repeat: 'monthly',
      repeatUntil: '2026-02-28',
      completed: { '2026-01-31': true, '2026-02-28': true },
      postponed: { '2026-01-31': '2026-02-02' },
    }),
  ];
  assert.equal(budget(d, '2026-02').opening, 0);
  assert.equal(budget(d, '2026-02').paid, 20000);
  assert.equal(budget(d, '2026-03').opening, -20000);
});

test('distribuição inclui categorias criadas, vazias, renomeadas e pagamentos sem categoria', () => {
  const d = initialData();
  d.categories.push({ id: 'custom', name: 'Faculdade', kind: 'budget' });
  assert.equal(budget(d, '2026-01').categories.find((c) => c.id === 'custom').amount, 0);
  d.activities = [
    activity({ type: 'payment', category: 'custom', amount: 50000 }),
    activity({ id: 'other', type: 'payment', category: 'removed', amount: 10000 }),
  ];
  assert.equal(budget(d, '2026-01').categories.find((c) => c.id === 'custom').amount, 50000);
  d.categories.find((c) => c.id === 'custom').name = 'Mensalidades';
  assert.equal(budget(d, '2026-01').categories.find((c) => c.id === 'custom').name, 'Mensalidades');
  assert.equal(budget(d, '2026-01').categories.find((c) => c.id === '').amount, 10000);
  d.categories = d.categories.filter((c) => c.id !== 'custom');
  assert.equal(
    budget(d, '2026-01').categories.some((c) => c.id === 'custom'),
    false,
  );
  assert.equal(budget(d, '2026-01').categories.find((c) => c.id === '').amount, 60000);
});
