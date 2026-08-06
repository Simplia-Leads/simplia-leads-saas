import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
    TAX_ID_COUNTRIES,
    TAX_ID_FIELD_LABEL,
    normalizeTaxId,
    taxIdHelperText,
    taxIdMaxLength,
} from "@/domain/billing/taxId";

/**
 * Country-aware tax id field — country selector + text input + helper text.
 * Replaces four hand-rolled copies of the same "RUC" field (Register,
 * CheckoutPage, CheckoutLookupPage, BillingProfileForm). Presentational only,
 * no business logic beyond delegating normalization to the domain module.
 */
export interface TaxIdFieldProps {
    idPrefix: string;
    taxId: string;
    taxIdCountry: string;
    onTaxIdChange: (value: string) => void;
    onCountryChange: (value: string) => void;
    disabled?: boolean;
    required?: boolean;
}

export const TaxIdField = ({
    idPrefix,
    taxId,
    taxIdCountry,
    onTaxIdChange,
    onCountryChange,
    disabled,
    required,
}: TaxIdFieldProps) => {
    const country = taxIdCountry || "EC";
    return (
        <div className="space-y-2 sm:col-span-2">
            <Label htmlFor={`${idPrefix}-taxId`}>
                {TAX_ID_FIELD_LABEL}
                {required && <span className="ml-0.5 text-red-600" aria-hidden="true">*</span>}
            </Label>
            <div className="flex gap-2">
                <Select value={country} onValueChange={onCountryChange} disabled={disabled}>
                    <SelectTrigger id={`${idPrefix}-taxIdCountry`} className="w-40 shrink-0">
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                        {TAX_ID_COUNTRIES.map((option) => (
                            <SelectItem key={option.code} value={option.code}>
                                {option.label}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
                <Input
                    id={`${idPrefix}-taxId`}
                    value={taxId}
                    maxLength={taxIdMaxLength(country)}
                    onChange={(event) => onTaxIdChange(normalizeTaxId(event.target.value, country))}
                    required={required}
                    disabled={disabled}
                    className="flex-1"
                />
            </div>
            <p className="text-xs text-muted-foreground">{taxIdHelperText(country)}</p>
        </div>
    );
};
