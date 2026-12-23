"""v1: guess and check (speculative decoding).

A small model, the draft, writes K guesses. The big model, the target, checks
all of them in ONE call. The guesses up to the first wrong one stay, and the
target adds one token of its own: a repair after a wrong guess, or a bonus when
all K were good. So every call gives between 1 and K + 1 tokens.

The text is not worse than in v0. Every text has exactly the same chance:

    p = the target's chance for a token, q = the draft's chance

    the draft writes the token with chance q, and it is kept with min(1, p / q).
    Together: min(p, q). Where the draft likes a token too much (q > p) that is
    right already. Where it likes it too little, p - q is missing, and that is
    exactly what the repair is drawn from.

A bad draft makes this slower, never worse. That is the problem of v1: K is
fixed. When most guesses are wrong, the time for K guesses is spent for nothing,
and v1 needs more time than v0.

The method and the proof: Leviathan et al. (arXiv 2211.17192, 2022) and,
independent of them, Chen et al. (arXiv 2302.01318, 2023).
"""


def speculative_step(context, draft, target, K, dice):
    """Returns the new tokens: the guesses that were kept, and one more."""
    guesses = []
    q = []
    for _ in range(K):
        chances = draft(context + guesses)[-1]
        guesses.append(dice.pick(chances))
        q.append(chances)

    # One call. p[i] is what the target wants at the place of guess i.
    p = target(context + guesses)[-K - 1 :]

    for i, guess in enumerate(guesses):
        good = p[i][guess] / q[i][guess]
        if dice.chance(good):
            continue
        repair = missing(p[i], q[i])
        return guesses[:i] + [dice.pick(repair)]

    bonus = p[K]
    return guesses + [dice.pick(bonus)]


def missing(p, q):
    """What the draft gives too rarely: the part of p above q."""
    rest = (p - q).clamp(min=0)
    if rest.sum() == 0:  # p and q are equal, only rounding said no
        return p
    return rest / rest.sum()
