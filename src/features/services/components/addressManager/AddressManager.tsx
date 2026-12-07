'use client'

import styles from './AddressManager.module.css';

import { useState } from 'react';
import { useTranslations } from 'next-intl';

import { createStreetAddress, createTerrainAddress, StreetAddress, TerrainAddress } from '../../types/address';
import { useAddresses } from '../../hooks/useAddresses';
import { ParsedAddress } from '@/shared/types/address';
import AddressAutocomplete from '@/shared/components/addressAutocomplete/AddressAutocomplete';

interface AddressManagerProps {
  /** Prévient le parent quand le formulaire d'adresse s'ouvre (ajout, modification) ou se ferme */
  onEditingChange?: (editing: boolean) => void;
}

/** Champs qui peuvent afficher une erreur sous eux */
type FieldName = 'civicAddress' | 'terrainDescription' | 'terrainCity';
type FieldErrors = Partial<Record<FieldName, string>>;

export default function AddressManager({ onEditingChange }: AddressManagerProps) {
  const t = useTranslations('services.addressManager');

  const { addresses, selectedAddressId, setSelectedAddressId, addAddress, removeAddress, updateAddress } = useAddresses();
  const [resolvingAddress, setResolvingAddress] = useState(false);

  const [typeAddress, setTypeAddress] = useState<"streetAddress" | "terrainAddress" | null>(null);

  const [address, setAddress] = useState<string>('');
  const [apartmentNumber, setApartmentNumber] = useState<string | null>(null);

  const [parsedAddress, setParsedAddress] = useState<ParsedAddress | null>(null);

  const [terrainDescription, setTerrainDescription] = useState('');
  const [terrainCity, setTerrainCity] = useState('');
  const [terrainAddress, setTerrainAddress] = useState('');

  const [addNewAddress, setAddNewAddress] = useState<boolean>(false);
  const [editingAddressId, setEditingAddressId] = useState<string | null>(null);

  // Erreurs affichées sous les champs (remplacent les alert())
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  const isFormOpen = addNewAddress;

  /** Efface l'erreur d'un champ dès que l'utilisateur le corrige */
  const clearFieldError = (field: FieldName) => {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  /** Props d'accessibilité d'un champ : lecteur d'écran averti de l'erreur */
  const errorProps = (field: FieldName) =>
    fieldErrors[field]
      ? { 'aria-invalid': true as const, 'aria-describedby': `${field}-error` }
      : {};

  const renderFieldError = (field: FieldName) =>
    fieldErrors[field] ? (
      <p id={`${field}-error`} className={styles.fieldError} role="alert">
        {fieldErrors[field]}
      </p>
    ) : null;

  const handleApartmentChange = (val: string) => {
    setApartmentNumber(val === '' || val === '0' ? null : val);
  };

  const handleTypeChange = (type: "streetAddress" | "terrainAddress") => {
    setTypeAddress(type);
    setFieldErrors({});
  };

  const handleAddNewAddress = () => {
    setAddNewAddress(true);
    onEditingChange?.(true);
  };

  const handleEdit = (addressId: string) => {
    setEditingAddressId(addressId);
    setSelectedAddressId(addressId);
    setFieldErrors({});

    const addressToEdit = addresses.find(addr => addr.id === addressId);

    if (addressToEdit) {
      if (addressToEdit.type === 'address') {
        setTypeAddress('streetAddress');
        setAddress(`${addressToEdit.streetNumber} ${addressToEdit.streetName}`);
        setParsedAddress({
          streetNumber: addressToEdit.streetNumber,
          streetName: addressToEdit.streetName,
          city: addressToEdit.city,
          province: 'QC',
          postalCode: addressToEdit.postalCode,
          formatted: `${addressToEdit.streetNumber} ${addressToEdit.streetName}, ${addressToEdit.city}`,
        });
        setApartmentNumber(addressToEdit.apartment || null);
      } else if (addressToEdit.type === 'terrain') {
        setTypeAddress('terrainAddress');
        setTerrainDescription(addressToEdit.description);
        setTerrainCity(addressToEdit.city);
        setTerrainAddress(addressToEdit.nearbyAddress || '');
      }
    }

    setAddNewAddress(true);
    onEditingChange?.(true);
  };

  const handleCancel = () => {
    setTypeAddress(null);

    setAddress('');
    setApartmentNumber(null);
    setParsedAddress(null);

    setTerrainDescription('');
    setTerrainCity('');
    setTerrainAddress('');

    setFieldErrors({});
    setAddNewAddress(false);
    setEditingAddressId(null);
    onEditingChange?.(false);
  };

  const handleSave = () => {
    // Adresse encore en chargement (code postal, ville…) : on attend
    if (resolvingAddress) return;

    let addressData: StreetAddress | TerrainAddress | null = null;

    if (typeAddress === "streetAddress") {
      if (!parsedAddress) {
        setFieldErrors({ civicAddress: t('selectFromList') });
        return;
      }
      if (!parsedAddress.streetNumber || !parsedAddress.postalCode) {
        setFieldErrors({ civicAddress: t('incompleteAddress') });
        return;
      }

      addressData = createStreetAddress({
        streetNumber: parsedAddress.streetNumber,
        streetName: parsedAddress.streetName,
        apartment: apartmentNumber || undefined,
        city: parsedAddress.city,
        postalCode: parsedAddress.postalCode,
      });
    }

    if (typeAddress === "terrainAddress") {
      // Toutes les erreurs du terrain d'un coup, plutôt qu'une à la fois
      const errors: FieldErrors = {};
      if (!terrainDescription.trim()) errors.terrainDescription = t('terrainDescriptionRequired');
      if (!terrainCity.trim()) errors.terrainCity = t('cityRequired');
      if (Object.keys(errors).length > 0) {
        setFieldErrors(errors);
        return;
      }

      addressData = createTerrainAddress({
        description: terrainDescription,
        city: terrainCity,
        ...(terrainAddress && { nearbyAddress: terrainAddress }),
      });
    }

    if (addressData) {
      if (editingAddressId) {
        updateAddress(editingAddressId, addressData);
      } else {
        const newId = addAddress(addressData);
        setSelectedAddressId(newId);
      }

      handleCancel();
    }
  };

  return (
    <>
    <fieldset className={styles.fieldset}>
        <legend className={styles.legend}>{t('savedListLegend')}</legend>
          <div className={styles.addressList}>
          {addresses.length === 0 ? (
            <p className={styles.empty}>{t('noAddress')}</p>
          ) : (
            addresses.map((addr) => (
              <div key={addr.id} className={styles.addressRow}>
                <label className={styles.address}>
                  <input
                    type="radio"
                    name="address"
                    value={addr.id}
                    checked={selectedAddressId === addr.id}
                    disabled={editingAddressId !== null && editingAddressId !== addr.id}
                    onChange={() => setSelectedAddressId(addr.id)}
                  />
                  {addr.type === 'address' && t('addressLine', { address: `${addr.streetNumber} ${addr.streetName} ${addr.apartment ? `#${addr.apartment}` : ''}` })}
                  {addr.type === 'terrain' && t('terrainLine', { details: `${addr.description} - ${addr.city} ${addr.nearbyAddress ? `( ${addr.nearbyAddress} )` : ''}` })}
                </label>

                <div className={styles.addressBtn}>
                  <button type="button" className={styles.editButton} onClick={() => handleEdit(addr.id)} disabled={isFormOpen}>
                    {t('edit')}
                  </button>
                  <button type="button" className={styles.deleteButton} onClick={() => removeAddress(addr.id)} disabled={isFormOpen}>
                    {t('delete')}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
        <button type='button' className={styles.addAddressButton} onClick={handleAddNewAddress} disabled={isFormOpen}>
          {t('addAddress')}
        </button>
    </fieldset>

    {addNewAddress &&
    <fieldset className={styles.fieldset}>
      <legend className={styles.legend}>{t('typeLegend')}</legend>
      <div className={styles.userChoice}>
          <label className={typeAddress === 'streetAddress' ? styles.checked : ''}>
              <input type="radio" id="residential" name="typeAddress" value="streetAddress" checked={typeAddress === "streetAddress"} onChange={() => handleTypeChange("streetAddress")} />
              {t('typeAddress')}
          </label>
          <label className={typeAddress === 'terrainAddress' ? styles.checked : ''}>
              <input type="radio" id="commercial" name="typeAddress" value="terrainAddress" checked={typeAddress === "terrainAddress"} onChange={() => handleTypeChange("terrainAddress")}/>
              {t('typeTerrain')}
          </label>
      </div>

      {typeAddress === 'streetAddress' &&<>
      <div className={styles.addAddress}>
        <label>{t('enterAddress')}</label>
        <div className={styles.addressDetails}>
          <div>
              <label htmlFor="civicAddress">{t('fullAddress')} <span className={styles.required}>*</span></label>
              <AddressAutocomplete
                id="civicAddress"
                value={address}
                onChange={(v) => {
                  setAddress(v);
                  clearFieldError('civicAddress');
                }}
                onSelect={(parsed) => {
                  setParsedAddress(parsed);
                  clearFieldError('civicAddress');
                }}
                onResolvingChange={setResolvingAddress}
              />
              {renderFieldError('civicAddress')}
          </div>

          <div>
              <label htmlFor="appartmentNumber">{t('apartment')}</label>
              <input
                  id="appartmentNumber"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={apartmentNumber ?? ''}
                  onChange={(e) => handleApartmentChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (!/[0-9]/.test(e.key) && !['Backspace', 'Delete', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.key)) {
                      e.preventDefault();
                    }
                  }}
                />
          </div>
        </div>
      </div>
      </>}

      {typeAddress === 'terrainAddress' &&<>
      <div className={styles.addTerrain}>
        <label>{t('terrainDetails')}</label>

        <div className={styles.terrainDetails}>
          <div>
              <label htmlFor="terrainDescription">{t('terrainDescription')} <span className={styles.required}>*</span></label>
              <textarea
                id="terrainDescription"
                placeholder={t('terrainPlaceholder')}
                value={terrainDescription}
                onChange={(e) => {
                  setTerrainDescription(e.target.value);
                  clearFieldError('terrainDescription');
                }}
                {...errorProps('terrainDescription')}
              />
              {renderFieldError('terrainDescription')}
          </div>

          <div>
              <label htmlFor="terrainCity">{t('city')} <span className={styles.required}>*</span></label>
              <input
                id="terrainCity"
                type="text"
                value={terrainCity}
                onChange={(e) => {
                  setTerrainCity(e.target.value);
                  clearFieldError('terrainCity');
                }}
                {...errorProps('terrainCity')}
              />
              {renderFieldError('terrainCity')}
          </div>

          <div>
              <label htmlFor="terrainAddress">
                {t('fullAddress')} <span className={styles.info}>{t('nearbyAddressHint')}</span>
              </label>
              <AddressAutocomplete
                id="terrainAddress"
                value={terrainAddress}
                onChange={setTerrainAddress}
                onResolvingChange={setResolvingAddress}
              />
          </div>
        </div>
      </div>
      </>}

      <div className={styles.actions}>
        {typeAddress &&
        <button type="button" className={styles.btnSave} onClick={handleSave} disabled={resolvingAddress}>
          {resolvingAddress ? t('loadingAddress') : t('save')}
        </button>}
        <button type="button" className={styles.btnCancel} onClick={handleCancel}>{t('cancel')}</button>
      </div>
    </fieldset>
    }
    </>
  );
}