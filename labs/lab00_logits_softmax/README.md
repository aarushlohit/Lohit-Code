# Lab 00: Logits, softmax and sampling

**Curriculum row:** linear algebra, probability, softmax (§16)
**Why it matters for the agent:** each token a model returns, including every character of a
tool call's JSON arguments, was *sampled* from a probability distribution. Temperature
and top-p settings change how often a model emits malformed tool calls. That is why §6
says "never execute partial streamed arguments" and "validate against schemas".

## 1. Theory

A language model's final layer produces a vector of **logits** $z \in \mathbb{R}^V$, one
real number per vocabulary token. They are unnormalized scores, not probabilities.

**Softmax** turns them into a distribution:

$$p_i = \frac{e^{z_i / T}}{\sum_j e^{z_j / T}}$$

Key properties (your tests check every one of them):

1. **Valid distribution.** Every $p_i > 0$ and $\sum p_i = 1$.
2. **Shift invariance.** $\text{softmax}(z + c) = \text{softmax}(z)$ for any constant $c$,
   because $e^{c}$ cancels. This is the basis of the **numerical stability trick**: compute
   with $z - \max(z)$, so the largest exponent is $e^0 = 1$. Without it, `exp(1000)` overflows to `inf`
   and you get `inf/inf = nan`.
3. **Temperature $T$.** $T<1$ sharpens the distribution toward the argmax, and $T>1$ flattens it toward
   uniform. As $T \to 0$ softmax becomes argmax (one-hot), so **$T=0$ is greedy decoding**. It cannot
   be computed literally (division by zero), so it is handled as a special case.
4. **Order preservation.** For $T>0$, higher logits always get higher probability.

**Top-p (nucleus) sampling:** sort tokens by probability in descending order. Keep the *smallest*
prefix whose cumulative probability reaches $p$, zero out the rest and renormalize. This cuts off
the long tail of unlikely tokens, which is where a stray `}` or invented tool name tends to come from.

**Sampling:** draw an index $i$ with probability $p_i$. Seed the random generator so
tests are deterministic. The same principle applies to the whole agent: reproducibility
comes from controlling every source of randomness.

### Connection to agent engineering

- Tool-calling sessions usually run at low temperature. That improves argument validity but does
  **not** guarantee it, so the harness still validates.
- Hosted APIs may ignore or clamp `temperature`/`top_p`, and gateways may route to providers
  with different defaults. Record what you send *and* what you observe.
- Even `T=0` is not always reproducible on hosted models (batching, floating-point
  non-determinism). That is one reason evaluation needs several samples (§19).

## 2. Exercise (you implement this)

Edit **`exercise.py`** only. Implement:

| Function | Contract |
| --- | --- |
| `softmax(logits, temperature=1.0)` | 1-D NumPy array in, probabilities out. Numerically stable. `temperature == 0` returns one-hot at the argmax (first index on ties). Negative temperature raises `ValueError`. |
| `top_p_filter(probs, p)` | Keep the smallest set of highest-probability tokens whose cumulative sum is `>= p`, renormalize, return the same shape. `p` must be in `(0, 1]`, otherwise raise `ValueError`. |
| `sample(logits, rng, temperature=1.0, top_p=1.0)` | Return an `int` token index, combining the two above. Use the supplied `numpy.random.Generator`. |

Rules: NumPy only, no SciPy or PyTorch. No loops over the vocabulary in `softmax`
(vectorize). Keep it short. A good solution is about 25 lines.

## 3. Run the tests

```bash
cd labs/lab00_logits_softmax
uv run --with numpy --with pytest pytest -q
```

They fail now (`NotImplementedError`). That is the starting point. Make them pass one at a
time, starting with the softmax tests.

## 4. Reflection (write 3–5 sentences in `JOURNAL.md` at the repo root)

1. What happens numerically if you remove the `max` subtraction and pass `[1000, 1001]`?
   Try it, and paste what you see.
2. Why does top-p use the *smallest* set reaching `p`, rather than all tokens above some threshold?
3. If a gateway silently ignores `temperature`, how could the agent detect that from the
   outside? (Hint: think about repeated sampling.)

When you're done, share your `exercise.py` and journal entry for review. Next in Phase 0:
tokenization and token counting (context budgets), then the gateway spike.
