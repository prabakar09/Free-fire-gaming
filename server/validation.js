export function cleanText(value) {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/\s+/g, ' ');
}

export function cleanMultiline(value) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
    .join('\n')
    .trim();
}

export function normalizeTeamName(name) {
  return cleanText(name).toLowerCase();
}

export function normalizePhone(rawPhone) {
  const raw = cleanText(rawPhone);
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return digits;
}

export function isValidPhone(rawPhone) {
  const normalized = normalizePhone(rawPhone);
  return /^\d{10,15}$/.test(normalized);
}

export function validateRegistrationPayload(body = {}) {
  const errors = {};

  const data = {
    teamName: cleanText(body.teamName),
    captainName: cleanText(body.captainName),
    captainPhone: cleanText(body.captainPhone),
    member2Name: cleanText(body.member2Name),
    member3Name: cleanText(body.member3Name),
    member4Name: cleanText(body.member4Name)
  };

  if (data.teamName.length < 2 || data.teamName.length > 40) {
    errors.teamName = 'Team Name must be between 2 and 40 characters.';
  }

  const nameChecks = [
    ['captainName', 'Captain Name'],
    ['member2Name', 'Player 2 Name'],
    ['member3Name', 'Player 3 Name'],
    ['member4Name', 'Player 4 Name']
  ];
  for (const [key, label] of nameChecks) {
    if (data[key].length < 2 || data[key].length > 50) {
      errors[key] = `${label} must be between 2 and 50 characters.`;
    }
  }

  if (!isValidPhone(data.captainPhone)) {
    errors.captainPhone = 'Enter a valid 10 to 15 digit contact number.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    data: {
      ...data,
      teamNameNormalized: normalizeTeamName(data.teamName),
      captainPhoneNormalized: normalizePhone(data.captainPhone)
    }
  };
}

export function validateTournamentSettingsPayload(body = {}) {
  const errors = {};
  const rawSlotsText =
    body.maxSlots === undefined || body.maxSlots === null ? '' : String(body.maxSlots).trim();
  const parsedMaxSlots = rawSlotsText === '' ? NaN : Number(rawSlotsText);
  const rawStatus = cleanText(body.registrationStatus).toUpperCase();
  const tournamentActive =
    body.tournamentActive === false ||
    body.tournamentActive === 0 ||
    String(body.tournamentActive).toLowerCase() === 'false' ||
    String(body.tournamentActive).toUpperCase() === 'INACTIVE'
      ? false
      : true;

  const data = {
    featuredBadge: cleanText(body.featuredBadge),
    heroPill: cleanText(body.heroPill) || 'Official Free Fire Esports Portal',
    heroDescription:
      cleanText(body.heroDescription) ||
      'Register your squad for PETAiKARAN GAMING esports tournaments. All tournament schedules, prizes, and entry fees are managed live by Admin.',
    matchFormat: cleanText(body.matchFormat) || '4-Player Squad',
    verificationLabel: cleanText(body.verificationLabel) || 'Admin Approved Slots',
    privacyLabel: cleanText(body.privacyLabel) || 'Encrypted Roster Shield',
    tournamentTitle: cleanText(body.tournamentTitle),
    tournamentSubtitle: cleanText(body.tournamentSubtitle),
    entryFee: cleanText(body.entryFee),
    prizePool: cleanText(body.prizePool),
    firstPrize: cleanText(body.firstPrize),
    secondPrize: cleanText(body.secondPrize),
    thirdPrize: cleanText(body.thirdPrize),
    tournamentDate: cleanText(body.tournamentDate),
    matchTiming: cleanText(body.matchTiming),
    timeZone: cleanText(body.timeZone) || 'IST',
    maxSlots: Number.isInteger(parsedMaxSlots) ? parsedMaxSlots : 0,
    registrationStatus: rawStatus === 'CLOSED' ? 'CLOSED' : 'OPEN',
    tournamentActive,
    rules: cleanMultiline(body.rules),
    upiId: cleanText(body.upiId),
    extraHighlights: []
  };

  if (Array.isArray(body.extraHighlights)) {
    data.extraHighlights = body.extraHighlights
      .slice(0, 6)
      .map((item) => ({
        label: cleanText(item?.label).slice(0, 32),
        value: cleanText(item?.value).slice(0, 40)
      }))
      .filter((item) => item.label && item.value);
  }

  if (data.featuredBadge.length > 40) {
    errors.featuredBadge = 'Championship Label must be at most 40 characters.';
  }
  if (data.heroPill.length > 60) {
    errors.heroPill = 'Hero status pill must be at most 60 characters.';
  }
  if (data.heroDescription.length > 350) {
    errors.heroDescription = 'Description must be at most 350 characters.';
  }
  if (data.tournamentTitle.length < 3 || data.tournamentTitle.length > 80) {
    errors.tournamentTitle = 'Tournament Title must be 3 to 80 characters.';
  }
  if (data.tournamentSubtitle.length > 120) {
    errors.tournamentSubtitle = 'Tournament Subtitle must be at most 120 characters.';
  }
  if (!data.firstPrize || data.firstPrize.length > 40) {
    errors.firstPrize = 'First Prize Amount is required (max 40 characters).';
  }
  if (data.secondPrize.length > 40) {
    errors.secondPrize = 'Second Prize must be at most 40 characters.';
  }
  if (data.thirdPrize.length > 40) {
    errors.thirdPrize = 'Third Prize must be at most 40 characters.';
  }
  if (!data.prizePool || data.prizePool.length > 40) {
    errors.prizePool = 'Total Prize Pool is required (max 40 characters).';
  }
  if (!data.entryFee || data.entryFee.length > 40) {
    errors.entryFee = 'Entry Fee Per Squad is required (max 40 characters).';
  }
  if (!data.tournamentDate || data.tournamentDate.length > 40) {
    errors.tournamentDate = 'Match Date is required.';
  }
  if (!data.matchTiming || data.matchTiming.length > 40) {
    errors.matchTiming = 'Match Starting Time is required.';
  }
  if (data.timeZone.length > 16) {
    errors.timeZone = 'Time Zone must be at most 16 characters.';
  }
  if (!Number.isInteger(parsedMaxSlots) || parsedMaxSlots < 1 || parsedMaxSlots > 1000) {
    errors.maxSlots = 'Maximum Team Slots must be a whole number between 1 and 1000.';
  }
  if (!['OPEN', 'CLOSED'].includes(rawStatus || 'OPEN')) {
    errors.registrationStatus = 'Registration Status must be OPEN or CLOSED.';
  }
  if (data.rules.length > 3000) {
    errors.rules = 'Tournament Rules must be at most 3000 characters.';
  }
  if (data.upiId.length > 80) {
    errors.upiId = 'UPI ID must be at most 80 characters.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    data
  };
}
