const WIDTHS = {
  small: "max-w-md",
  form: "max-w-3xl 2xl:max-w-4xl",
  wide: "max-w-4xl 2xl:max-w-5xl",
  split: "max-w-6xl",
};

type Props = { width?: keyof typeof WIDTHS; children: React.ReactNode };

/** For pages too narrow to fill a big screen: keeps the title and form together in the middle. */
export function CenteredPage({ width = "form", children }: Props) {
  return <div className={`mx-auto ${WIDTHS[width]}`}>{children}</div>;
}
