// Merchant: the mine's shopkeeper.
// Compile with `npm run ink` (or export JSON from Inky) to merchant.json.
//
// Items are never named here. Slots 1-3 are the merchant's default_items, and
// prices come from its `prices` attribute (actors.json), paid in its `currency` ("wealth" = any banked treasure).
// The sell menu lists the player's unequipped items (unpriced ones at `default_price`), as
// sellable 1, 2, 3...; it pays half the listed price for them (1 for anything
// unidentified). A slot may carry a haggle: a lower price if the player throws
// in one of their items (the merchant's `haggle_for`), rolled once per slot.

EXTERNAL speaker_slot(slot)
EXTERNAL can_buy(slot)
EXTERNAL buy(slot)
EXTERNAL haggle_offer(slot)
EXTERNAL offer_price(slot)
EXTERNAL funds()
EXTERNAL buy_with_offer(slot)
EXTERNAL sellable_count()
EXTERNAL sell(n)

{ greet > 0:
    Back again? My prices haven't changed.
- else:
    Welcome, welcome! Everything has a price.
}
-> greet

=== greet ===
+ [Buy] -> shop
+ [Sell] -> buyback
+ [Farewell.] -> END

=== shop ===
You have [funds] to spend.
+ {speaker_slot(1)} [\[speaker_slot:1\] for \[price:1\]] -> purchase(1)
+ {speaker_slot(2)} [\[speaker_slot:2\] for \[price:2\]] -> purchase(2)
+ {speaker_slot(3)} [\[speaker_slot:3\] for \[price:3\]] -> purchase(3)
+ {speaker_slot(1) && haggle_offer(1)} [\[speaker_slot:1\] for \[offer_price:1\] and your \[offer_item:1\]] -> haggle(1)
+ {speaker_slot(2) && haggle_offer(2)} [\[speaker_slot:2\] for \[offer_price:2\] and your \[offer_item:2\]] -> haggle(2)
+ {speaker_slot(3) && haggle_offer(3)} [\[speaker_slot:3\] for \[offer_price:3\] and your \[offer_item:3\]] -> haggle(3)
+ [Something else] -> greet

=== haggle(slot) ===
{ funds() >= offer_price(slot):
    { buy_with_offer(slot): A pleasure. I'll take good care of the [taken]. | Your pack is full. Make some room first. }
- else:
    Even at that price, you can't afford it.
}
-> shop

=== purchase(slot) ===
{ can_buy(slot):
    { buy(slot): A fine choice. Enjoy the [given]. | Your pack is full. Make some room first. }
- else:
    You can't afford that, friend.
}
-> shop

=== buyback ===
{ sellable_count() == 0:
    You have nothing I'd buy.
    -> greet
}
What have you got? I pay in [currency].
+ {sellable_count() >= 1} [Sell \[sellable:1\] for \[sell_price:1\]] -> selling(1)
+ {sellable_count() >= 2} [Sell \[sellable:2\] for \[sell_price:2\]] -> selling(2)
+ {sellable_count() >= 3} [Sell \[sellable:3\] for \[sell_price:3\]] -> selling(3)
+ {sellable_count() >= 4} [Sell \[sellable:4\] for \[sell_price:4\]] -> selling(4)
+ [Never mind] -> greet

=== selling(n) ===
{ sell(n): Pleasure doing business. | You've no room for the coins! }
-> buyback

// Inky preview fallbacks for the EXTERNALs above.
=== function speaker_slot(slot) ===
~ return 1
=== function can_buy(slot) ===
~ return true
=== function buy(slot) ===
~ return true
=== function sellable_count() ===
~ return 2
=== function sell(n) ===
~ return true
=== function haggle_offer(slot) ===
~ return slot == 2
=== function offer_price(slot) ===
~ return 15
=== function funds() ===
~ return 30
=== function buy_with_offer(slot) ===
~ return true
