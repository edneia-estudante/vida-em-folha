export const TYPES = {
  appointment: ['Compromisso', 'calendar', '#b8664e'],
  task: ['Tarefa', 'check', '#758263'],
  study: ['Estudo', 'book', '#bd963f'],
  payment: ['Pagamento', 'wallet', '#c77b62'],
  income: ['Recebimento', 'wallet', '#4d8a79'],
  shopping: ['Compras', 'bag', '#b28c65'],
  health: ['Saúde', 'heart', '#ac7885'],
  wellness: ['Bem-estar', 'sun', '#899a65'],
};
export const uid = () => crypto.randomUUID();
export const localDate = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const dateObj = (s) => new Date(s + 'T12:00:00');
export const addDays = (s, n) => {
  const d = dateObj(s);
  d.setDate(d.getDate() + n);
  return localDate(d);
};
export const money = (v) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format((v || 0) / 100);
export function initialData() {
  return {
    activities: [],
    goals: [],
    logs: [],
    notes: [],
    profile: { avatar: '' },
    categories: [
      ...['Trabalho', 'Estudos', 'Saúde e bem-estar', 'Guardar dinheiro'].map((name, i) => ({
        id: 'g' + i,
        name,
        kind: 'goal',
        savings: i === 3,
      })),
      ...[
        'Moradia',
        'Alimentação',
        'Saúde',
        'Transporte',
        'Educação',
        'Materiais de limpeza e uso doméstico',
        'Equipamentos',
        'Assinaturas',
        'Lazer',
        'Dinheiro guardado',
      ].map((name, i) => ({ id: 'b' + i, name, kind: 'budget', savings: i === 9 })),
    ],
  };
}
export const isISODate = (value) =>
  typeof value === 'string' &&
  /^[1-9]\d{3}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(dateObj(value).getTime()) &&
  localDate(dateObj(value)) === value;
export const validRepeatUntil = (a) =>
  a.repeatUntil == null ||
  a.repeatUntil === '' ||
  (a.repeat !== 'none' && isISODate(a.repeatUntil) && a.repeatUntil >= a.date);
export function repeatsOn(a, date) {
  if (date < a.date || (a.repeat !== 'none' && a.repeatUntil && date > a.repeatUntil)) return false;
  if (a.repeat === 'daily') return true;
  if (a.repeat === 'weekly')
    return Math.round((dateObj(date) - dateObj(a.date)) / 86400000) % 7 === 0;
  if (a.repeat === 'monthly') {
    const d = dateObj(date),
      base = dateObj(a.date);
    return (
      d.getDate() ===
      Math.min(base.getDate(), new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())
    );
  }
  return date === a.date;
}
export function occurrences(a, from, to) {
  const out = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (repeatsOn(a, d) && !a.postponed?.[d])
      out.push({ ...a, origin: d, day: d, done: !!a.completed?.[d] });
  }
  for (const [origin, day] of Object.entries(a.postponed || {})) {
    if (repeatsOn(a, origin) && day >= from && day <= to)
      out.push({ ...a, origin, day, done: !!a.completed?.[origin] });
  }
  return out;
}
export const between = (data, from, to) =>
  data.activities
    .flatMap((a) => occurrences(a, from, to))
    .sort(
      (a, b) => a.day.localeCompare(b.day) || (a.time || '23:59').localeCompare(b.time || '23:59'),
    );
export const forDay = (data, date) => between(data, date, date);
export function monthBounds(month) {
  const [y, m] = month.split('-').map(Number);
  return [month + '-01', localDate(new Date(y, m, 0))];
}
export function openingBalance(data, month) {
  const overrides = data.budgetOpeningBalances || {};
  const anchor = Object.keys(overrides)
    .filter((m) => m <= month && isISODate(m + '-01') && Number.isSafeInteger(overrides[m]))
    .sort()
    .at(-1);
  let value = anchor ? overrides[anchor] : 0;
  const from = anchor ? anchor + '-01' : '',
    to = month + '-01';
  for (const a of data.activities) {
    if (!['payment', 'income'].includes(a.type)) continue;
    for (const [origin, done] of Object.entries(a.completed || {})) {
      const day = a.postponed?.[origin] || origin;
      if (done && repeatsOn(a, origin) && day >= from && day < to)
        value += (a.type === 'income' ? 1 : -1) * (a.amount || 0);
    }
  }
  return value;
}
export function budgetCategories(data, rows) {
  const groups = data.categories
    .filter((c) => c.kind === 'budget')
    .map((c) => ({ ...c, amount: 0 }));
  let uncategorized = 0;
  for (const a of rows.filter((a) => a.type === 'payment')) {
    const category = groups.find((c) => c.id === a.category);
    if (category) category.amount += a.amount || 0;
    else uncategorized += a.amount || 0;
  }
  if (uncategorized)
    groups.push({ id: '', name: 'Sem categoria', kind: 'budget', amount: uncategorized });
  return groups;
}
export function budget(data, month) {
  const rows = between(data, ...monthBounds(month)).filter((a) =>
    ['payment', 'income'].includes(a.type),
  );
  const sum = (type, done) =>
    rows
      .filter((a) => a.type === type && (done === undefined || a.done === done))
      .reduce((n, a) => n + (a.amount || 0), 0);
  const reserve = data.activities
    .filter(
      (a) => a.type === 'payment' && data.categories.find((c) => c.id === a.category)?.savings,
    )
    .reduce(
      (n, a) => n + Object.values(a.completed || {}).filter(Boolean).length * (a.amount || 0),
      0,
    );
  const opening = openingBalance(data, month),
    income = sum('income'),
    expense = sum('payment'),
    paid = sum('payment', true),
    received = sum('income', true);
  return {
    rows,
    income,
    expense,
    paid,
    received,
    reserve,
    opening,
    balance: opening + received - paid,
    projected: opening + income - expense,
    categories: budgetCategories(data, rows),
  };
}
export function budgetCategoryDetails(data, month, categoryId) {
  const summary = budget(data, month);
  const category = summary.categories.find((item) => item.id === categoryId);
  if (!category) return null;
  const knownCategories = new Set(
    data.categories.filter((item) => item.kind === 'budget').map((item) => item.id),
  );
  const rows = summary.rows.filter(
    (item) =>
      item.type === 'payment' &&
      (categoryId ? item.category === categoryId : !knownCategories.has(item.category)),
  );
  const paid = rows
    .filter((item) => item.done)
    .reduce((total, item) => total + (item.amount || 0), 0);
  return { category, rows, total: category.amount, paid, unpaid: category.amount - paid };
}

export const WELLBEING_VERSION = 3;
// Cada posição corresponde a uma nota de 1 a 5, com zero ou mais respostas.
export const WELLBEING_SCALES = [
  {
    key: 'mood',
    title: 'Humor',
    question: 'Como você está se sentindo? (humor)',
    color: '#a3482c',
    choices: [
      ['Triste', 'Nervosa'],
      ['Agitado(a)', 'Preguiçoso(a)'],
      ['Ansioso(a)', 'Desanimado(a)'],
      ['Tranquilo(a)'],
      ['Alegre'],
    ],
  },
  {
    key: 'energy',
    title: 'Nível de energia',
    question: 'Nível de energia',
    color: '#87601d',
    choices: [
      ['Muito baixa', 'Muito ativa'],
      ['Ativa', 'Baixa'],
      ['Um pouco baixa', 'Um pouco ativa'],
      ['Equilibrada'],
      ['Animada'],
    ],
  },
  {
    key: 'sleepQuality',
    title: 'Qualidade do sono',
    question: 'Qualidade do sono',
    color: '#476345',
    choices: [
      ['Custei para dormir', 'Acordei 3h e não dormi mais'],
      ['Acordei cansado(a)', 'Acordei mais de 3 vezes à noite'],
      ['Dormi muito, mas me sinto cansada', 'Dormi pouco e me sinto cansada'],
      ['Dormi pouco, mas me sinto descansada', 'Dormi muito, e me sinto descansada'],
      ['Reparador'],
    ],
  },
  {
    key: 'speed',
    title: 'Velocidade dos pensamentos',
    question: 'Velocidade dos pensamentos',
    color: '#536b98',
    choices: [
      ['Muito acelerada', 'Muito lenta'],
      [],
      ['Um pouco mais lenta', 'Um pouco mais acelerada'],
      [],
      ['Normal'],
    ],
  },
  {
    key: 'content',
    title: 'Conteúdo dos pensamentos',
    question: 'Conteúdo dos pensamentos',
    color: '#86507b',
    choices: [
      ['Catastróficos'],
      ['Negativos'],
      ['Um pouco negativos'],
      ['Um pouco positivos'],
      ['Positivos'],
    ],
  },
];
// Na versão 2, humor e sono eram números. As demais respostas já eram textos.
const version2Labels = {
  mood: ['Triste', 'Ansioso(a)', 'Agitado(a)', 'Tranquilo(a)', 'Alegre'],
  sleepQuality: ['Insônia', 'Acordei cansado(a)', 'Muitos despertares', 'Regular', 'Reparador'],
  energy: ['Muito baixa', 'Muito ativa', 'Baixa', 'Ativa', 'Equilibrada'],
  speed: [
    'Muito acelerada',
    'Muito lenta',
    'Um pouco mais lenta',
    'Um pouco mais acelerada',
    'Normal',
  ],
  content: ['Catastróficos', 'Negativos', 'Um pouco negativos', 'Um pouco positivos', 'Positivos'],
};
export function wellbeingScore(log, key) {
  const scale = WELLBEING_SCALES.find((s) => s.key === key);
  if (!scale) return null;
  if (log.scaleVersion === WELLBEING_VERSION) {
    const index = scale.choices.findIndex((group) => group.includes(log[key]));
    return index < 0 ? null : index + 1;
  }
  if (log.scaleVersion !== 2) return null;
  const value = ['mood', 'sleepQuality'].includes(key)
    ? log[key]
    : version2Labels[key].indexOf(log[key]) + 1;
  return Number.isInteger(value) && value >= 1 && value <= 5 ? value : null;
}
export function wellbeingLabel(log, key) {
  if (log.scaleVersion === WELLBEING_VERSION) {
    return wellbeingScore(log, key) ? log[key] : 'Não informado';
  }
  if (log.scaleVersion === 2) {
    const score = wellbeingScore(log, key);
    return score ? version2Labels[key][score - 1] : 'Não informado';
  }
  const oldLabels = {
    mood: ['Triste', 'Ansioso(a)', 'Tranquilo(a)', 'Alegre', 'Muito alegre'],
    sleepQuality: ['Péssimo', 'Ruim', 'Regular', 'Reparador', 'Excelente'],
  };
  return oldLabels[key]
    ? oldLabels[key][log[key] - 1] || 'Não informado'
    : log[key] || 'Não informado';
}
export function activityGroup(activity) {
  return activity.goalId ? 'goal' : activity.type === 'wellness' ? 'health' : activity.type;
}
export function activityDisplayTitle(activity, goals) {
  if (!activity.goalId) return activity.title;
  const goal = goals.find((g) => g.id === activity.goalId);
  if (goal?.title === activity.title) return activity.title;
  return `${goal?.title || 'Projeto'} · etapa ${activity.title}`;
}
export function mondayOf(date) {
  return addDays(date, -((dateObj(date).getDay() + 6) % 7));
}

export function goalWeek(data, date) {
  const start = mondayOf(date);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const activities = data.activities.filter((a) => a.goalId);
  const tasks = between({ activities }, start, days[6]);
  return { start, days, tasks };
}

// Only dated steps become activities. Keeping the others on the goal also keeps
// them outside the calendar, reminders and budget.
export function saveGoalSteps(data, goal, entries) {
  const pending = [];
  const scheduled = [];
  for (const entry of entries) {
    const title = entry.title.trim();
    if (!title || title.length > 200) throw new Error('Informe o nome de cada etapa.');
    if (entry.date) {
      scheduled.push({ ...entry, goalId: goal.id });
    } else {
      pending.push({ id: entry.stepId || uid(), title, amount: entry.amount || 0 });
    }
  }
  if (scheduled.length) createGoalTasks(data, scheduled);
  goal.unscheduled = pending;
}

export function createGoalTasks(data, entries) {
  if (!entries.length) throw new Error('Selecione pelo menos um projeto ou uma etapa.');
  let reserve = data.categories.find((c) => c.kind === 'budget' && c.savings);
  const selected = new Set();
  const tasks = entries.map(({ goalId, stepId, title, date, time = '', amount }) => {
    const goal = data.goals.find((g) => g.id === goalId);
    if (!goal) throw new Error('Projeto não encontrado. Abra o planejamento novamente.');
    if (stepId) {
      const step = goal.unscheduled?.find((s) => s.id === stepId);
      if (!step || selected.has(step))
        throw new Error('Etapa indisponível. Atualize o planejamento.');
      selected.add(step);
    }
    if (!title.trim() || !isISODate(date)) throw new Error('Informe a tarefa e a data.');
    const savings = !!data.categories.find((c) => c.id === goal.category)?.savings;
    if (savings) {
      if (!Number.isSafeInteger(amount) || amount <= 0)
        throw new Error('Informe o valor a guardar em cada tarefa.');
      reserve ||= { id: uid(), name: 'Dinheiro guardado', kind: 'budget', savings: true };
    }
    return {
      id: stepId || uid(),
      goalId,
      title: title.trim(),
      date,
      time,
      type: savings ? 'payment' : goal.category === 'g1' ? 'study' : 'task',
      category: savings ? reserve.id : '',
      amount: savings ? amount : 0,
      savings,
      repeat: 'none',
      completed: {},
      postponed: {},
    };
  });
  for (const goal of data.goals) {
    if (goal.unscheduled) goal.unscheduled = goal.unscheduled.filter((s) => !selected.has(s));
  }
  if (reserve && !data.categories.includes(reserve)) data.categories.push(reserve);
  data.activities.push(...tasks);
}
export function goalProgress(data, id) {
  const unscheduled = data.goals.find((g) => g.id === id)?.unscheduled || [];
  const steps = data.activities
    .filter((a) => a.goalId === id)
    .sort(
      (a, b) =>
        (a.postponed?.[a.date] || a.date).localeCompare(b.postponed?.[b.date] || b.date) ||
        (a.time || '23:59').localeCompare(b.time || '23:59'),
    );
  return {
    steps,
    unscheduled,
    total: steps.length + unscheduled.length,
    done: steps.filter((a) => Object.values(a.completed || {}).some(Boolean)).length,
    postponed: steps.filter((a) => Object.keys(a.postponed || {}).length).length,
  };
}
