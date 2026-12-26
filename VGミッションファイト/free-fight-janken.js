const FreeFightJanken = (() => {
  const hands = [
    {value:'rock', label:'グー', icon:'✊'},
    {value:'scissors', label:'チョキ', icon:'✌️'},
    {value:'paper', label:'パー', icon:'✋'}
  ];
  const orders = [
    {label:'先攻を選ぶ', value:'first'},
    {label:'後攻を選ぶ', value:'second'}
  ];
  const label = value => hands.find(hand => hand.value === value)?.label;
  const firstSeat = (winner, order) => order === 'second' ? 1 - winner : winner;

  function winner(first, second) {
    if (first === second) return null;
    const index = hands.findIndex(hand => hand.value === first);
    return hands[(index + 1) % hands.length].value === second ? 0 : 1;
  }

  return {hands, orders, label, winner, firstSeat};
})();
if (typeof module !== 'undefined') module.exports = FreeFightJanken;
