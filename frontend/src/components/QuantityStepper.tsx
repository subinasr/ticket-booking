interface QuantityStepperProps {
    label: string;
    value: number;
    max: number;
    onChange: (value: number) => void;
}

export function QuantityStepper({ label, value, max, onChange }: QuantityStepperProps) {
    return (
        <div role="group" aria-label={`${label} quantity`}>
            <button type="button" aria-label={`Decrease ${label}`} disabled={value <= 0} onClick={() => onChange(value - 1)}>
                −
            </button>
            <output aria-label={`${label} selected`}>{value}</output>
            <button type="button" aria-label={`Increase ${label}`} disabled={value >= max} onClick={() => onChange(value + 1)}>
                +
            </button>
        </div>
    );
}
