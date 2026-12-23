/**
 * @file Modal form for adding a new curriculum module to a course.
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
  const [moduleData, setModuleData] = useState({ title: '', description: '', content: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!show) {
      setModuleData({ title: '', description: '', content: '' });
      setError('');
    }
  }, [show]);

  const handleChange = (e) => {
    setModuleData((prev) => ({ ...prev, [e.target.name]: e.target.value }));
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
      setModuleData({ title: '', description: '', content: '' });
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

        <div>
          <Label htmlFor="create-module-title" className="mb-1.5">
            {t('modal.moduleTitleLabel')}
          </Label>
          <Input
            id="create-module-title"
            type="text"
            name="title"
            dir={moduleData.title ? 'auto' : undefined}
            required
            value={moduleData.title}
            onChange={handleChange}
            placeholder={t('modal.moduleTitlePh')}
          />
        </div>

        <div>
          <Label htmlFor="create-module-desc" className="mb-1.5">
            {t('modal.moduleSummaryLabel')}
          </Label>
          <Input
            id="create-module-desc"
            type="text"
            name="description"
            dir={moduleData.description ? 'auto' : undefined}
            required
            value={moduleData.description}
            onChange={handleChange}
            placeholder={t('modal.moduleSummaryPh')}
          />
        </div>

        <div>
          <Label htmlFor="create-module-content" className="mb-1.5">
            {t('modal.moduleOverviewLabel')}
          </Label>
          <Textarea
            id="create-module-content"
            name="content"
            dir={moduleData.content ? 'auto' : undefined}
            rows={3}
            required
            value={moduleData.content}
            onChange={handleChange}
            placeholder={t('modal.moduleOverviewPh')}
          />
        </div>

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
            {loading ? t('common.saving') : t('modal.saveModule')}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
