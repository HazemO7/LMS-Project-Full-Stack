/**
 * @file Modal form for updating a curriculum module's title, summary, and overview notes.
 */
import React, { useEffect, useState } from 'react';
import { Modal } from './ui/Modal';
import { AlertBanner } from './ui/AlertBanner';
import { ModuleFormFields, ModuleFormFooter } from './ModuleFormFields';
import { modulesAPI } from '../services/api';
import { useLanguage } from '../context/LanguageContext';

const EMPTY_MODULE = { title: '', description: '', content: '' };

const buildModuleForm = (moduleData) => ({
  title: moduleData?.title || '',
  description: moduleData?.description || '',
  content: moduleData?.content || '',
});

const extractUpdatedModule = (res) => res.module || res.data || res;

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
  const [formData, setFormData] = useState(EMPTY_MODULE);
  const [initialContent, setInitialContent] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!show || !moduleData) return;
    const seeded = buildModuleForm(moduleData);
    setFormData(seeded);
    setInitialContent(seeded.content);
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
      // Omit untouched `content` so title/summary-only edits do not clobber concurrent overview updates.
      const payload = { title: formData.title, description: formData.description };
      if (formData.content !== initialContent) {
        payload.content = formData.content;
      }
      const res = await modulesAPI.update(mId, payload);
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
        <ModuleFormFields
          idPrefix="edit-module"
          formData={formData}
          onFieldChange={handleFieldChange}
          t={t}
        />
        <ModuleFormFooter
          onHide={onHide}
          loading={loading}
          submitLabel={t('modal.saveModule')}
          t={t}
        />
      </form>
    </Modal>
  );
};
