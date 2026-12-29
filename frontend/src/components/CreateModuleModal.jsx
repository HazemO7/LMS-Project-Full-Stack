/**
 * @file Modal form for adding a new curriculum module to a course.
 */
import React, { useEffect, useState } from 'react';
import { Modal } from './ui/Modal';
import { AlertBanner } from './ui/AlertBanner';
import { ModuleFormFields, ModuleFormFooter } from './ModuleFormFields';
import { modulesAPI } from '../services/api';
import { useLanguage } from '../context/LanguageContext';

const EMPTY_MODULE = { title: '', description: '', content: '' };

/**
 * Modal dialog for creating a new module inside the given course.
 * Resets form fields and errors whenever closed so reopened dialogs start clean.
 *
 * @param {object} props - Component props.
 * @param {boolean} props.show - Controls modal visibility.
 * @param {() => void} props.onHide - Callback invoked to close the modal.
 * @param {string} props.courseId - Target course identifier attached to the created module.
 * @param {(module: object) => void} props.onModuleCreated - Callback receiving the created module object.
 * @returns {React.ReactElement} Module creation modal.
 */
export const CreateModuleModal = ({
  show,
  onHide,
  courseId,
  onModuleCreated,
}) => {
  const { t, tServer } = useLanguage();
  const [moduleData, setModuleData] = useState(EMPTY_MODULE);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!show) {
      setModuleData(EMPTY_MODULE);
      setError('');
    }
  }, [show]);

  const handleFieldChange = (field, value) => {
    setModuleData((prev) => ({ ...prev, [field]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const newModuleRes = await modulesAPI.create({ ...moduleData, course: courseId });
      const newModule = newModuleRes.data || newModuleRes;

      onModuleCreated(newModule);
      onHide();
      setModuleData(EMPTY_MODULE);
    } catch (err) {
      setError(err.message || 'Failed to create module');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={show}
      onClose={onHide}
      title={t('modal.addModuleTitle')}
      description={t('modal.addModuleDesc')}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <AlertBanner variant="error">{tServer(error)}</AlertBanner>}
        <ModuleFormFields
          idPrefix="create-module"
          formData={moduleData}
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
