export const customRuleEvents: Record<string, string> = {
  '6ab431f2e905c1db68748c9c': 'Mudkip’s Marsh Pit #6',
  '6afcb394b2fccaf0272d4f28':
    'Mega Evolutions ONLY Cup // FazzCup Championships',
  '6afacae4b2fccaf0272d3d4a': 'Veteran’s Cup - S1',
  '6b0a4d9ae0b5cca158bbf4aa': 'Chadweezy95 VGC | Best Charizard User Tourney!',
  '6b1b5b2510f9412be58ba42c': 'Chadweezy95 VGC|Battle of Regidrago! TM Ep44!',
  '6b0e3e53ada8eea1c94d6b0f': 'Chadweezy95 VGC | Battle of Mega Heatran TM43!',
};

export const customRuleSeries = ['Off Meta Fight Club'];

export const standardRuleEvents: Record<string, string> = {};

export const tournamentRulesUrl = (id: string): string =>
  `https://play.limitlesstcg.com/tournament/${id}/details`;

export const standingsTournamentId = (url: string): string | undefined =>
  /^https:\/\/play\.limitlesstcg\.com\/tournament\/([0-9a-f]{24})\/standings$/.exec(
    url
  )?.[1];
