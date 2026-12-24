const FreeFightJanken = (() => {
  const hands = [
    {value:'rock', label:'グー'},
    {value:'scissors', label:'チョキ'},
    {value:'paper', label:'パー'}
  ];
  const label = value => hands.find(hand => hand.value === value)?.label;

  function winner(first, second) {
    if (first === second) return null;
    const index = hands.findIndex(hand => hand.value === first);
    return hands[(index + 1) % hands.length].value === second ? 0 : 1;
  }

  return {hands, label, winner};
})();
if (typeof module !== 'undefined') module.exports = FreeFightJanken;
