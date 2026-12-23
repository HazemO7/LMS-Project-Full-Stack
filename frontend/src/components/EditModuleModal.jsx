/**
 * @file Modal form for updating a curriculum module's title and description.
 */
import React, { useEffect, useState } from 'react';
import { Modal } from './ui/Modal';
import { AlertBanner } from './ui/AlertBanner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { modulesAPI } from '../services/api';
import { useLanguage } from '../context/LanguageContext';

const buildModuleForm = (moduleData) => ({
  title: moduleData?.title || '',
  description: moduleData?.description || '',
});

const extractUpdatedModule = (res) => res.module || res.data || res;

const EditModuleFormFields = ({ formData, onChange, t }) => (
  <>
    <div>
      <Label htmlFor="edit-module-title" className="mb-1.5">
        {t('modal.moduleTitleLabel')}
      </Label>
      <Input
        id="edit-module-title"
        type="text"
        dir={formData.title ? 'auto' : undefined}
        required
        value={formData.title}
        onChange={(e) => onChange('title', e.target.value)}
      />
    </div>

    <div>
      <Label htmlFor="edit-module-desc" className="mb-1.5">
        {t('modal.moduleObjectiveLabel')}
      </Label>
      <Textarea
        id="edit-module-desc"
        rows={3}
        dir={formData.description ? 'auto' : undefined}
        required
        value={formData.description}
        onChange={(e) => onChange('description', e.target.value)}
      />
    </div>
  </>
);

const ModalFormFooter = ({ onHide, loading, submitLabel, t }) => (
  <div className="flex flex-wrap justify-end gap-3 border-t border-mountain pt-4">
    <Button
      type="button"
      variant="outline"
      onClick={onHide}
      disabled={loading}
    >
      {t('common.cancel')}
    </Button>
    <Button
      type="submit"
      disabled={loading}
    >
      {loading ? t('common.saving') : submitLabel}
    </Button>
  </div>
);

/**
 * Modal dialog for editing an existing module's title and objective description.
 *
 * @param {object} props - Component props.
 * @param {boolean} props.show - Controls modal visibility.
 * @param {() => void} props.onHide - Callback invoked when closing the modal.
 * @param {object|null} props.moduleData - Module document used to seed the form.
 * @param {(updatedModule: object) => void} props.onUpdate - Callback receiving the saved module.
 * @returns {React.ReactElement} Module editing modal.
 */
export const EditModuleModal = ({ show, onHide, moduleData, onUpdate }) => {
  const { t, tServer } = useLanguage();
  const [formData, setFormData] = useState({ title: '', description: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!show || !moduleData) return;
    setFormData(buildModuleForm(moduleData));
    setError('');
  }, [show, moduleData]);

  const handleFieldChange = (field, value) =>
    setFormData((prev) => ({ ...prev, [field]: value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const mId = moduleData._id || moduleData.id;
      const res = await modulesAPI.update(mId, formData);
      onUpdate(extractUpdatedModule(res));
      onHide();
    } catch (err) {
      setError(err.message || 'Failed to update module');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal open={show} onClose={onHide} title={t('modal.editModuleTitle')}>
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <AlertBanner variant="error">{tServer(error)}</AlertBanner>}
        <EditModuleFormFields formData={formData} onChange={handleFieldChange} t={t} />
        <ModalFormFooter onHide={onHide} loading={loading} submitLabel={t('modal.saveModule')} t={t} />
      </form>
    </Modal>
  );
};
