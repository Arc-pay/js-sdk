import { describe, expect, it } from "vitest";
import { buildStyleFromAppearance } from "../../src/elements/style";

describe("appearance variables", () => {
  it("maps every variable to its CSS property", () => {
    const style = buildStyleFromAppearance({
      variables: {
        fontFamily: "a",
        fontSize: "1px",
        fontWeight: "400",
        fontStyle: "italic",
        fontVariantNumeric: "tabular-nums",
        fontFeatureSettings: '"tnum" 1',
        lineHeight: "2",
        letterSpacing: "1px",
        textAlign: "left",
        colorText: "red",
        colorPlaceholder: "gray",
        colorBackground: "white",
        caretColor: "blue",
        border: "0",
        borderColor: "black",
        borderRadius: "2px",
        boxShadow: "none",
        height: "3px",
        padding: "4px",
        outline: "none",
      },
    });
    expect(style).toEqual({
      base: {
        "font-family": "a",
        "font-size": "1px",
        "font-weight": "400",
        "font-style": "italic",
        "font-variant-numeric": "tabular-nums",
        "font-feature-settings": '"tnum" 1',
        "line-height": "2",
        "letter-spacing": "1px",
        "text-align": "left",
        color: "red",
        "--arcpay-placeholder-color": "gray",
        "background-color": "white",
        "caret-color": "blue",
        border: "0",
        "border-color": "black",
        "border-radius": "2px",
        "box-shadow": "none",
        height: "3px",
        padding: "4px",
        outline: "none",
      },
    });
  });

  it("colours the states of a theme, with success winning over text on complete", () => {
    const style = buildStyleFromAppearance({
      theme: "arcpay",
      variables: { colorText: "red", colorDanger: "black", colorSuccess: "green" },
    });
    expect(style.focus?.color).toBe("red");
    expect(style.empty?.color).toBe("red");
    expect(style.complete?.color).toBe("green");
    expect(style.invalid?.color).toBe("black");
  });
});
